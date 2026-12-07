/* Official AgentGuard lockup: the supplied emblem (original pixels) followed by the name as text.
   Do not redraw, recolour or stretch the emblem: CSS sets its height only, so the proportions always follow the image. */
export function Brand({ href = '/' }: { href?: string }) {
  return (
    <a className="brand" href={href}>
      <img src="/agentguard-emblem.png" alt="" width={90} height={88} />
      <span>AgentGuard</span>
    </a>
  );
}
