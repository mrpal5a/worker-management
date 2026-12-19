/** Wraps a table so IT scrolls sideways, never the page body. */
export function TableWrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="register-table overflow-x-auto rounded-xl border border-border-base">
      <table className="tabular w-full min-w-[32rem] text-left text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, right = false }: { children?: React.ReactNode; right?: boolean }) {
  return (
    <th
      className={`border-b border-border-base bg-surface-raised py-3 font-medium text-text-muted ${right ? 'text-right' : ''}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, right = false }: { children?: React.ReactNode; right?: boolean }) {
  return (
    <td className={`border-b border-border-base py-2.5 ${right ? 'text-right' : ''}`}>
      {children}
    </td>
  );
}

/** A body row with a subtle hover highlight, so scanning a dense table has a visual anchor. */
export function Tr({
  children,
  dim = false,
  className = '',
}: {
  children: React.ReactNode;
  dim?: boolean;
  className?: string;
}) {
  return (
    <tr className={`transition-colors hover:bg-surface-sunken/60 ${dim ? 'opacity-40' : ''} ${className}`}>
      {children}
    </tr>
  );
}
