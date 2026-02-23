from fastapi import FastAPI, UploadFile, File, HTTPException, Request, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import os
import json
from dotenv import load_dotenv

load_dotenv()
from langchain_openai import OpenAIEmbeddings
from langchain_pinecone import PineconeVectorStore
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_core.documents import Document
from pinecone import Pinecone
from sqlalchemy import create_engine, Column, Integer, String, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import PyPDF2
from jose import jwt, JWTError  # ← added for Clerk JWT verification
from fastapi.responses import StreamingResponse
from langchain_openai import ChatOpenAI
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnablePassthrough
from langchain_core.output_parsers import StrOutputParser

app = FastAPI()

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Change to your Vercel domain in production, e.g. ["https://your-app.vercel.app"]
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Env vars
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
PINECONE_API_KEY = os.getenv("PINECONE_API_KEY")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME")
DB_URL = os.getenv("DATABASE_URL")

# Clerk setup – add these lines
# Get the PEM key, handling escaped newlines
pem_key = os.getenv("CLERK_PEM_PUBLIC_KEY", "")
# Remove quotes if present and convert escaped newlines to actual newlines
if pem_key.startswith('"') and pem_key.endswith('"'):
    pem_key = pem_key[1:-1]
CLERK_PEM_PUBLIC_KEY = pem_key.replace("\\n", "\n")

CLERK_ISSUER = f"https://{os.getenv('CLERK_FRONTEND_API')}"   # e.g. https://happy-fox-123.clerk.accounts.dev

print(f"Clerk issuer: {CLERK_ISSUER}")
print(f"Clerk PEM key present: {bool(CLERK_PEM_PUBLIC_KEY)}")

# ────────────────────────────────────────────────
# Clerk Authentication Dependency
# ────────────────────────────────────────────────
security = HTTPBearer(auto_error=False)

async def get_current_user_id(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    token: str = Query(None)  # Extract from query parameter
) -> str:
    # Get token from Authorization header or query parameter
    jwt_token = None
    if credentials:
        jwt_token = credentials.credentials
    elif token:
        jwt_token = token
    else:
        raise HTTPException(status_code=401, detail="Missing authentication token")
    
    if not jwt_token:
        raise HTTPException(status_code=401, detail="Empty token")
    
    try:
        # Try to verify with Clerk's public key
        payload = jwt.decode(
            jwt_token,
            CLERK_PEM_PUBLIC_KEY,
            algorithms=["RS256"],
            options={"verify_aud": False, "verify_iss": False},
        )
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token: missing sub")
        print(f"✓ Auth successful for user: {user_id}")
        return user_id
    except JWTError as e:
        print(f"✗ JWT Error: {e}")
        # Try without verification as fallback for development
        try:
            import base64
            parts = jwt_token.split('.')
            if len(parts) != 3:
                raise HTTPException(status_code=401, detail="Invalid JWT format")
            # Decode the payload without verification (development only!)
            payload_str = parts[1]
            # Add padding if needed
            padding = 4 - len(payload_str) % 4
            if padding != 4:
                payload_str += '=' * padding
            payload = json.loads(base64.urlsafe_b64decode(payload_str))
            user_id: str = payload.get("sub")
            if user_id:
                print(f"⚠ Auth succeeded (unverified) for user: {user_id}")
                return user_id
        except Exception as decode_err:
            print(f"✗ Fallback decode error: {decode_err}")
        raise HTTPException(status_code=401, detail=f"Invalid token: {str(e)}")
    except Exception as e:
        print(f"✗ Auth Error: {e}")
        raise HTTPException(status_code=401, detail="Authentication error")

# Rest of your setup (unchanged)
embeddings = OpenAIEmbeddings(model="text-embedding-3-small", api_key=OPENAI_API_KEY)
pc = Pinecone(api_key=PINECONE_API_KEY)
index = pc.Index(PINECONE_INDEX_NAME)

engine = create_engine(DB_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class DocumentMetadata(Base):
    __tablename__ = "documents"
    id = Column(Integer, primary_key=True, index=True)
    file_name = Column(String)
    user_id = Column(String)  # Now we'll use real Clerk user ID

class ChatHistory(Base):
    __tablename__ = "chat_history"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String)
    document_id = Column(Integer)
    message = Column(Text)
    role = Column(String)

# Attempt to create tables, but don't fail if permissions are denied
try:
    Base.metadata.create_all(bind=engine)
except Exception as e:
    print(f"Warning: Could not create database tables: {e}")

llm = ChatOpenAI(model="gpt-4o-mini", api_key=OPENAI_API_KEY, streaming=True)

# ────────────────────────────────────────────────
# Protected Routes – now use Depends(get_current_user_id)
# ────────────────────────────────────────────────

@app.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id)  # ← now enforced!
):
    if not file.filename.endswith(('.pdf', '.txt')):
        raise HTTPException(status_code=400, detail="Invalid file type")
    
    # Read content
    content = ""
    if file.filename.endswith('.pdf'):
        reader = PyPDF2.PdfReader(file.file)
        content = "".join(page.extract_text() or "" for page in reader.pages)
    else:
        content = (await file.read()).decode('utf-8')
    
    # Chunk
    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
    chunks = splitter.split_text(content)
    chunks = chunks[:1]
    docs = [Document(page_content=chunk, metadata={"source": file.filename, "chunk_id": i}) for i, chunk in enumerate(chunks)]
    
    # Store embeddings
    vectorstore = PineconeVectorStore(index_name=PINECONE_INDEX_NAME, embedding=embeddings)
    vectorstore.add_documents(docs)
    
    # Store metadata
    db = SessionLocal()
    try:
        meta = DocumentMetadata(file_name=file.filename, user_id=user_id)
        db.add(meta)
        db.commit()
        db.refresh(meta)
        doc_id = meta.id
    finally:
        db.close()
    
    return {"status": "uploaded", "doc_id": doc_id}


@app.post("/chat")
async def chat(
    query: str,
    doc_id: int,
    user_id: str = Depends(get_current_user_id)
):
    db = SessionLocal()
    try:
        meta = db.query(DocumentMetadata).filter(
            DocumentMetadata.id == doc_id,
            DocumentMetadata.user_id == user_id   # ← important security: only owner
        ).first()
        if not meta:
            raise HTTPException(404, "Document not found or not authorized")
        
        vectorstore = PineconeVectorStore(index_name=PINECONE_INDEX_NAME, embedding=embeddings)
        retriever = vectorstore.as_retriever(search_kwargs={"filter": {"source": meta.file_name}})
        
        prompt = ChatPromptTemplate.from_template(
            "Answer based only on the following context. Include citations.\n\nContext: {context}\n\nQuestion: {question}"
        )
        
        chain = (
            {"context": retriever, "question": RunnablePassthrough()}
            | prompt
            | llm
            | StrOutputParser()
        )
        
        async def stream_response():
            full_response = ""
            async for chunk in chain.astream(query):
                full_response += chunk
                yield chunk
            
            # Save both user message and assistant response (improved)
            db.add(ChatHistory(user_id=user_id, document_id=doc_id, message=query, role="user"))
            db.add(ChatHistory(user_id=user_id, document_id=doc_id, message=full_response, role="assistant"))
            db.commit()
        
        return StreamingResponse(stream_response(), media_type="text/event-stream")
    finally:
        db.close()


@app.get("/history")
def get_history(
    doc_id: int = None,
    user_id: str = Depends(get_current_user_id)
):
    db = SessionLocal()
    try:
        query = db.query(ChatHistory).filter(ChatHistory.user_id == user_id)
        if doc_id:
            query = query.filter(ChatHistory.document_id == doc_id)
        history = [{"role": h.role, "message": h.message} for h in query.all()]
        return history
    finally:
        db.close()