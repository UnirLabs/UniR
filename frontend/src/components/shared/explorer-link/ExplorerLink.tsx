import type { AnchorHTMLAttributes, ReactElement, ReactNode } from "react";

import { getStellarExplorerUrl, type StellarExplorerResource } from "@/lib/stellar-explorer";
import { cn } from "@/lib/utils";

export type ExplorerLinkProps = Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "children" | "href" | "rel" | "target"
> & {
  type: StellarExplorerResource;
  id: string;
  children?: ReactNode;
};

export const ExplorerLink = ({
  "aria-label": ariaLabel,
  children,
  className,
  id,
  type,
  ...props
}: ExplorerLinkProps): ReactElement => (
  <a
    {...props}
    href={getStellarExplorerUrl(type, id)}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={ariaLabel ?? id}
    className={cn("text-primary underline-offset-4 hover:underline", className)}
  >
    {children ?? id}
  </a>
);
