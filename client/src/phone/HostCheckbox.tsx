import { useState } from "react";

/** Show the host's tap immediately while the authoritative setting travels over the LAN. */
export function HostCheckbox({ checked, change }: { checked: boolean; change: (value: boolean) => Promise<boolean> }) {
  const [pending, setPending] = useState<boolean | null>(null);
  return <input type="checkbox" checked={pending ?? checked} onChange={async e => {
    const selected = e.target.checked;
    setPending(selected);
    try { await change(selected); }
    finally { setPending(null); }
  }}/>;
}
