// app/page.tsx
import {
  SignInButton,
  SignUpButton,
  SignedIn,
  SignedOut,
  UserButton,
} from "@clerk/nextjs";
import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Navbar */}
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-2xl font-bold text-indigo-600">DocChat</div>
            <span className="text-sm text-slate-500 font-medium">
              AI Document Assistant
            </span>
          </div>

          <div className="flex items-center gap-4">
            <SignedOut>
              <SignInButton mode="modal">
                <button className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 transition">
                  Sign in
                </button>
              </SignInButton>

              <SignUpButton mode="modal">
                <button className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-sm">
                  Get Started
                </button>
              </SignUpButton>
            </SignedOut>

            <SignedIn>
              <Link
                href="/chat"
                className="px-5 py-2.5 text-sm font-medium rounded-lg bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition"
              >
                Go to Chat
              </Link>

              <UserButton
                afterSignOutUrl="/"
                appearance={{
                  elements: {
                    avatarBox: "w-9 h-9",
                  },
                }}
              />
            </SignedIn>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="max-w-5xl mx-auto px-6 py-20 text-center">
        <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-slate-900 mb-6">
          Talk to your documents.<br />
          <span className="text-indigo-600">Get answers instantly.</span>
        </h1>

        <p className="text-xl text-slate-600 max-w-3xl mx-auto mb-10">
          Upload PDFs or text, ask natural questions, and receive precise answers 
          with source citations — powered by modern AI.
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <SignedOut>
            <SignUpButton mode="modal">
              <button className="px-8 py-4 text-lg font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-lg shadow-indigo-200/50">
                Start Free – No credit card needed
              </button>
            </SignUpButton>
          </SignedOut>

          <SignedIn>
            <Link
              href="/chat"
              className="px-8 py-4 text-lg font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-lg shadow-indigo-200/50"
            >
              Open Your Dashboard →
            </Link>
          </SignedIn>

          <Link
            href="#learn-more"
            className="px-8 py-4 text-lg font-medium text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition"
          >
            Learn more
          </Link>
        </div>
      </main>

      {/* Very quick features */}
      <section className="py-20 bg-white border-t">
        <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-3 gap-10 text-center">
          <div>
            <div className="text-5xl mb-4">📄</div>
            <h3 className="text-xl font-semibold mb-2">Upload Documents</h3>
            <p className="text-slate-600">PDFs, TXT — any text-based file</p>
          </div>
          <div>
            <div className="text-5xl mb-4">💬</div>
            <h3 className="text-xl font-semibold mb-2">Ask Anything</h3>
            <p className="text-slate-600">Natural language questions & follow-ups</p>
          </div>
          <div>
            <div className="text-5xl mb-4">🔍</div>
            <h3 className="text-xl font-semibold mb-2">With Citations</h3>
            <p className="text-slate-600">Answers reference exact document parts</p>
          </div>
        </div>
      </section>
    </div>
  );
}