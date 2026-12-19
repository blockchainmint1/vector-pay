import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { selectSetupAddressFn, suggestSetupAddressFn } from "@/lib/embed/address.functions";
import type { AddressSuggestion, MailingAddress } from "@/lib/embed/address";

export function SetupAddressInput({ session, value, onChange, onSelect }: {
  session: string | null; value: string; onChange: (v: string) => void; onSelect: (v: MailingAddress) => void;
}) {
  const suggest = useServerFn(suggestSetupAddressFn);
  const select = useServerFn(selectSetupAddressFn);
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  const [message, setMessage] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [active, setActive] = useState(false);
  const [manual, setManual] = useState(false);
  const interaction = useRef<string | null>(null);
  const revision = useRef(0);
  const cache = useRef(new Map<string, AddressSuggestion[]>());

  useEffect(() => {
    setItems([]);
    if (manual || !active || !session || value.trim().length < 3) return;
    const current = ++revision.current;
    const query = value.trim();
    if (!interaction.current) interaction.current = crypto.randomUUID();
    const token = interaction.current;
    const timer = window.setTimeout(async () => {
      const saved = cache.current.get(query);
      if (saved) { setItems(saved); return; }
      try {
        const r = await suggest({ data: { session, query, interaction: token } });
        if (revision.current !== current) return;
        if (!r.ok) { setActive(false); setManual(true); setMessage(r.error); return; }
        if (cache.current.size >= 20) cache.current.clear();
        cache.current.set(query, r.suggestions);
        setItems(r.suggestions);
        setMessage(r.suggestions.length ? "" : "No matching addresses. You can enter yours manually.");
      } catch {
        if (revision.current === current) { setActive(false); setManual(true); setMessage("Suggestions unavailable. You can still enter your address manually."); }
      }
    }, 300);
    return () => { window.clearTimeout(timer); revision.current++; };
  }, [manual, active, session, value, suggest]);

  async function choose(item: AddressSuggestion) {
    if (!session || !interaction.current || selecting) return;
    const token = interaction.current;
    ++revision.current;
    setActive(false); setItems([]); setSelecting(true); setMessage("Filling address…");
    try {
      const r = await select({ data: { session, placeId: item.id, interaction: token } });
      // Edits are disabled during selection; don't apply a result after a session change or unmount.
      if (selectionSession.current !== session) return;
      if (!r.ok) setMessage(r.error);
      else { onSelect(r.address); setMessage("Address filled. Please check it and add your apartment or suite if needed."); }
    } catch { if (selectionSession.current === session) setMessage("Couldn't fill that address. Please enter it manually."); }
    finally { interaction.current = null; cache.current.clear(); setSelecting(false); }
  }
  const selectionSession = useRef(session);
  useEffect(() => { selectionSession.current = session; return () => { selectionSession.current = null; }; }, [session]);

  return (
    <div className="space-y-1">
      <Command shouldFilter={false} className="border border-input bg-background"
        onKeyDown={(e) => { if (e.key === "Escape") { setActive(false); setItems([]); } }}>
        <CommandInput aria-label="Street address" placeholder="Street address" autoComplete="address-line1"
          required minLength={3} maxLength={200} value={value} disabled={selecting}
          className="h-12 text-base" onValueChange={(v) => { revision.current++; onChange(v); setActive(true); setMessage(""); }} />
        {active && items.length > 0 && (
          <>
            <CommandList aria-label="Address suggestions" className="max-h-56">
              {items.map((item) => <CommandItem key={item.id} value={item.id} onSelect={() => void choose(item)}
                className="cursor-pointer whitespace-normal py-3 text-sm">{item.text}</CommandItem>)}
            </CommandList>
            <p translate="no" className="border-t px-3 py-2 text-right font-sans text-xs font-normal not-italic tracking-normal whitespace-nowrap text-foreground">Google Maps</p>
          </>
        )}
      </Command>
      <p className="text-xs text-muted-foreground">Street text is sent to Google for suggestions. You can still enter and correct your address manually.</p>
      <button type="button" disabled={selecting} className="text-xs text-primary underline"
        onClick={() => { revision.current++; setManual(!manual); setActive(false); setItems([]); setMessage(""); interaction.current = null; cache.current.clear(); }}>
        {manual ? "Use address suggestions" : "Enter address manually"}
      </button>
      {manual && <p className="text-xs text-muted-foreground">Manual entry — no address lookups are sent.</p>}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}