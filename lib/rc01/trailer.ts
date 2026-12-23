import { parseAction, type Rc01Action } from "./actions";

/**
 * How a text-only model acts on the page. It may end its answer with one line
 *
 *   @@RC01 {"actions":[{"type":"navigate","path":"/about"}],"followups":["..."]}
 *
 * which is cut out of the visible text and validated like any tool call. One
 * request does the work of a tool-call round trip, which matters on a
 * free tier that is slow and counts every request.
 */
export const TRAILER_MARK = "@@RC01";
const MAX_ACTIONS = 3;
const MAX_FOLLOWUPS = 3;

const START = /\s*(?:`{3,}\w*\s*)?@@RC01/;
/** Anything at the end of the text that might turn out to be the start of the line. */
const MAYBE_START = /\s*(?:`+\w*\s*)?(?:@(?:@(?:R(?:C(?:0)?)?)?)?)?$/;

export function parseFollowups(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length >= 3 && item.length <= 90)
    .slice(0, MAX_FOLLOWUPS);
}

export function createTrailerFilter() {
  let held = "";
  let trailer: string | null = null;
  return {
    /** Feed streamed text in, get the part that is safe to show. */
    push(text: string): string {
      if (trailer !== null) {
        trailer += text;
        return "";
      }
      held += text;
      const start = START.exec(held);
      const cut = start ? start.index : (MAYBE_START.exec(held)?.index ?? held.length);
      const visible = held.slice(0, cut);
      if (start) trailer = held.slice(start.index + start[0].length);
      held = start ? "" : held.slice(cut);
      return visible;
    },
    end(): { text: string; actions: Rc01Action[]; followups: string[] } {
      const none = { text: held, actions: [], followups: [] };
      if (trailer === null) return none;
      const json = trailer.slice(trailer.indexOf("{"), trailer.lastIndexOf("}") + 1);
      try {
        const data = JSON.parse(json) as { actions?: unknown; followups?: unknown };
        const actions = (Array.isArray(data.actions) ? data.actions : [])
          .map((item) => parseAction((item as { type?: unknown } | null)?.type, item))
          .filter((action): action is Rc01Action => action !== null)
          .slice(0, MAX_ACTIONS);
        return { text: "", actions, followups: parseFollowups(data.followups) };
      } catch {
        return none;
      }
    },
  };
}
