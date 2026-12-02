/** Text between triple backticks is shown as code. Everything else is plain text, never HTML. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const pieces = String(text).split('```');
  return (
    <div className={'rich ' + (className ?? '')}>
      {pieces.map((piece, i) => i % 2
        ? <pre key={i}><code>{piece.replace(/^[\w+#-]*\r?\n/, '').replace(/\s+$/, '')}</code></pre>
        : piece ? <p key={i}>{piece.trim()}</p> : null)}
    </div>
  );
}
