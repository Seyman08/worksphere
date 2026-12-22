import type { ReactNode } from "react";

/** Each page's content rises in gently when you move to it. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="animate-rise-in">{children}</div>;
}
