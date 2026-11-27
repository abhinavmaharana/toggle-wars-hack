import Link from "next/link";

export default function NotFound() {
  return (
    <main className="w nf" id="main">
      <div>
        <div className="eyebrow">404</div>
        <h1>This page is not on the ladder.</h1>
        <p>The link may be old or mistyped. The live console, the shopper view and the Trust Panel are all one tap away.</p>
        <Link className="btn p" href="/live">
          Open the live console
        </Link>
      </div>
    </main>
  );
}
