export function Flash({ saved, error }: { saved?: string; error?: string }) {
  return (
    <>
      {saved ? <div className="notice">保存しました。</div> : null}
      {error ? <div className="notice error">{decodeURIComponent(error)}</div> : null}
    </>
  );
}
