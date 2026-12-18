import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1>ページが見つかりません</h1>
      <p className="muted">URL をご確認ください。</p>
      <p><Link href="/">トップへ戻る</Link></p>
    </>
  );
}
