import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import type { Block } from "../types";
import { useStore, type Loc } from "../store";
import { parseClipboard } from "../paste";
import { placeCaret } from "../caret";

interface Props {
  block: Block;
  loc?: Loc; // absent → read-only
  parentId?: string;
}

export const emptyRows = (r: number, c: number): string[][] =>
  Array.from({ length: r }, () => Array.from({ length: c }, () => ""));

/**
 * A light table: cells you type in, Tab to move along (a new row past the last cell), and a small
 * strip of row/column tools while a cell has the caret.
 */
export function TableBlock({ block, loc, parentId }: Props) {
  const updateBlock = useStore((s) => s.updateBlock);
  const deleteBlock = useStore((s) => s.deleteBlock);
  const focusId = useStore((s) => s.focusId);
  const clearFocus = useStore((s) => s.clearFocus);
  const rows = block.rows?.length ? block.rows : emptyRows(2, 2);
  const width = rows[0]?.length ?? 0;
  const readOnly = !loc;
  const [at, setAt] = useState<{ r: number; c: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // Cell to put the caret in once the rows have been redrawn.
  const pending = useRef<{ r: number; c: number } | null>(null);

  const cell = (r: number, c: number) =>
    wrap.current?.querySelector<HTMLElement>(
      `.cell[data-r="${r}"][data-c="${c}"]`,
    );
  const focusCell = (r: number, c: number, end = false) => {
    const el = cell(r, c);
    if (el) placeCaret(el, end ? "end" : 0);
  };

  useEffect(() => {
    if (focusId === block.id) {
      focusCell(0, 0);
      clearFocus();
    }
  }, [focusId, block.id, clearFocus]);

  useEffect(() => {
    if (!pending.current) return;
    focusCell(pending.current.r, pending.current.c);
    pending.current = null;
  });

  const setRows = (next: string[][]) =>
    loc && updateBlock(loc, block.id, { rows: next }, parentId);

  const insertRow = (after: number) => {
    const next = [...rows];
    next.splice(
      after + 1,
      0,
      Array.from({ length: width }, () => ""),
    );
    pending.current = { r: after + 1, c: at?.c ?? 0 };
    setRows(next);
  };
  const insertCol = (after: number) => {
    pending.current = { r: at?.r ?? 0, c: after + 1 };
    setRows(
      rows.map((row) => [
        ...row.slice(0, after + 1),
        "",
        ...row.slice(after + 1),
      ]),
    );
  };
  const removeTable = () => loc && deleteBlock(loc, block.id, parentId);
  const deleteRow = (r: number) => {
    if (rows.length <= 1) return removeTable();
    pending.current = { r: Math.min(r, rows.length - 2), c: at?.c ?? 0 };
    setRows(rows.filter((_, i) => i !== r));
  };
  const deleteCol = (c: number) => {
    if (width <= 1) return removeTable();
    pending.current = { r: at?.r ?? 0, c: Math.min(c, width - 2) };
    setRows(rows.map((row) => row.filter((_, i) => i !== c)));
  };

  const onInput = (r: number, c: number, el: HTMLElement) =>
    setRows(
      rows.map((row, i) =>
        i === r ? row.map((v, j) => (j === c ? el.innerHTML : v)) : row,
      ),
    );

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, r: number, c: number) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    if (e.shiftKey) {
      if (c > 0) focusCell(r, c - 1, true);
      else if (r > 0) focusCell(r - 1, width - 1, true);
    } else if (c < width - 1) focusCell(r, c + 1, true);
    else if (r < rows.length - 1) focusCell(r + 1, 0, true);
    else insertRow(r);
  };

  // A cell takes one run of text: pasted lines stack inside it.
  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
    e.preventDefault();
    const html = parseClipboard(e.clipboardData)
      .map((p) =>
        p.type === "table"
          ? (p.rows ?? []).map((row) => row.join(" · ")).join("<br>")
          : p.text,
      )
      .filter(Boolean)
      .join("<br>");
    if (html) document.execCommand("insertHTML", false, html);
  };

  // Cells are uncontrolled, like block text: seeded, and re-synced only while not being typed in.
  const seed = (el: HTMLElement | null, html: string) => {
    if (el && document.activeElement !== el && el.innerHTML !== html)
      el.innerHTML = html;
  };

  return (
    <div
      ref={wrap}
      className={"table-wrap" + (at ? " active" : "")}
      onBlurCapture={(e) => {
        const to = e.relatedTarget;
        if (!(to instanceof Node) || !wrap.current?.contains(to)) setAt(null);
      }}
    >
      {at && !readOnly && (
        <div className="table-tools" onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => insertRow(at.r)}>+ Row</button>
          <button onClick={() => insertCol(at.c)}>+ Column</button>
          <button onClick={() => deleteRow(at.r)}>− Row</button>
          <button onClick={() => deleteCol(at.c)}>− Column</button>
          <button
            className={block.header ? "on" : ""}
            onClick={() =>
              loc &&
              updateBlock(loc, block.id, { header: !block.header }, parentId)
            }
          >
            Header row
          </button>
          <button className="danger" onClick={removeTable}>
            Delete table
          </button>
        </div>
      )}
      <div className="table-scroll">
        <table className={"doc-table" + (block.header ? " has-header" : "")}>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.map((html, c) => {
                  const Tag = block.header && r === 0 ? "th" : "td";
                  return (
                    <Tag
                      key={c}
                      className="cell"
                      data-r={r}
                      data-c={c}
                      contentEditable={!readOnly}
                      suppressContentEditableWarning
                      ref={(el) => seed(el, html)}
                      onFocus={() => setAt({ r, c })}
                      onInput={(e) => onInput(r, c, e.currentTarget)}
                      onKeyDown={(e) => onKeyDown(e, r, c)}
                      onPaste={onPaste}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
