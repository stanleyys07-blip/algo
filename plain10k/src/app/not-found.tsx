import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24">
      <h1 className="text-4xl">We could not find that page</h1>
      <Link href="/" className="mt-4 inline-block text-claret underline underline-offset-4">Look up a company</Link>
    </div>
  );
}
