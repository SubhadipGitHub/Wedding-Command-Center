import { useEffect, useState } from "react";

// Is the browser on the network?
//
// This lived inline in the driver console, which is where it mattered first: a
// driver loses signal under a flyover and needs to be told, because everything
// that screen does next is a write to a server it can't reach. The family's
// deck and a guest's invitation have exactly the same problem and were saying
// nothing about it, so the hook moved here rather than being written a second
// and third time.
//
// The initial value is `true`, not `navigator.onLine`, deliberately. These are
// client components but Next renders them on the server first, where there is
// no `navigator` at all — and even in the browser, reading it during the first
// render is a hydration mismatch waiting to happen. So the first paint assumes
// the optimistic case and the effect corrects it a frame later, which is the
// same reasoning `lib/sticky.ts` spells out for localStorage. Assuming *online*
// is the right way round: a page that flashes "you're offline" while loading
// normally would be lying far more often than the reverse.
//
// One caveat worth knowing: `navigator.onLine` is false only when the OS says
// there is no network interface at all. A wifi connection that is associated
// but has no route to the internet — a captive portal, a hotel's sign-in page —
// reports `true`. That case is caught by the request layer instead (see
// `lib/request.ts`), not here.
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return online;
}
