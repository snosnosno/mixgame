"use client";

import { useEffect, useRef, useState } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { countReport, countTask, cutRight, ROUND, rowsOf, sum, type CountNote, type Row, type Stack } from "@/dealing/chipWork";
import { formatAmount, NumPad } from "../NumPad";
import { IconPlay } from "../Icons";
import { ResultRewards, type Rewards } from "../Progress";
import { ChipDesk } from "./ChipDesk";

interface Task {
  stacks: Stack[];
  rows: Row[];
}
const draw = (n: number): Task => {
  const stacks = countTask(n, Math.random);
  return { stacks, rows: rowsOf(stacks) };
};

/** Ten stacks to cut and count, each with more chips than the last. */
export function ChipDrill({ before = [], onMove, onEnd }: { before?: readonly CountNote[]; onMove: (notes: readonly CountNote[]) => void; onEnd: (notes: CountNote[]) => void }) {
  const { t } = useI18n();
  const [task, setTask] = useState(() => draw(before.length));
  const [rows, setRows] = useState<readonly Row[]>(task.rows);
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState<CountNote[]>([...before]);
  const [answered, setAnswered] = useState(false);
  const began = useRef(0);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    began.current = performance.now();
  }, [task]);
  useEffect(() => {
    if (answered) next.current?.focus();
  }, [answered]);

  const right = sum(task.stacks);
  const submit = () => {
    const all = [...notes, { right: Number(value) === right, cut: rows.every(cutRight), ms: performance.now() - began.current }];
    setNotes(all);
    onMove(all);
    setAnswered(true);
  };
  const goOn = () => {
    if (notes.length === ROUND) return onEnd(notes);
    const fresh = draw(notes.length);
    setTask(fresh);
    setRows(fresh.rows);
    setValue("");
    setAnswered(false);
  };
  const last = notes[notes.length - 1];

  return (
    <div className="relative -mx-3 -mb-8 -mt-4 flex min-h-[520px] flex-1 flex-col overflow-hidden bg-felt-950 sm:mx-auto sm:mb-0 sm:w-full sm:max-w-3xl sm:rounded-3xl flat:min-h-[300px] flat:max-w-none lg:max-w-5xl">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
        <span className="tabular whitespace-nowrap font-bold">{fill(t("chipCountOf"), { n: answered ? notes.length : notes.length + 1, all: ROUND })}</span>
        <span className="break-keep text-right text-white/80">{t("chipHow_count")}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col flat:flex-row lg:flex-row">
      <ChipDesk start={task.rows} onRows={setRows} />
      <div className="px-3 flat:w-72 flat:self-end lg:w-80 lg:self-end pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
        {!answered && <NumPad inline compact value={value} onChange={setValue} onSubmit={submit} label={t("chipTotal")} />}
        {answered && (
          <div className="flex flex-col gap-2.5 text-center">
            <p role="status" className={`tabular text-lg font-extrabold ${last.right ? "text-gold-300" : "text-red-200"}`}>
              {last.right ? fill(t("chipRight"), { sum: formatAmount(right) }) : fill(t("chipWrong"), { said: formatAmount(Number(value)), sum: formatAmount(right) })}
            </p>
            <ul className="tabular flex flex-wrap justify-center gap-x-4 gap-y-1 text-[15px]">
              {task.stacks.map((s) => (
                <li key={s.value}>
                  {formatAmount(s.value)} × {s.count} = {formatAmount(s.value * s.count)}
                </li>
              ))}
            </ul>
            <p className="break-keep text-sm text-white/80">{t(last.cut ? "chipCutRight" : "chipCutWrong")}</p>
            <button ref={next} type="button" className="btn-primary w-full" onClick={goOn}>
              {t(notes.length === ROUND ? "chipToResult" : "chipNext")}
            </button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

export function ChipResult({ notes, rewards, busy, onNew, onSetup }: { notes: CountNote[]; rewards: Rewards | null; busy: boolean; onNew: () => void; onSetup: () => void }) {
  const { t } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const r = countReport(notes);
  const facts = [
    [t("chipResultRight"), `${r.right}/${r.all}`],
    [t("chipResultCut"), `${r.cut}/${r.all}`],
    [t("chipResultEach"), fill(t("chipSeconds"), { n: (r.each / 1000).toFixed(1) })],
  ];
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col gap-4 p-5">
      <h2 ref={title} tabIndex={-1} className="text-center text-2xl font-black tracking-tight outline-none">
        {t("chipResult")}
      </h2>
      <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-felt-950/40 py-3 text-center">
        {facts.map(([name, value]) => (
          <div key={name} className="flex flex-col-reverse px-1">
            <dt className="break-keep text-xs text-white/70">{name}</dt>
            <dd className="tabular text-2xl font-extrabold">{value}</dd>
          </div>
        ))}
      </dl>
      {rewards && <ResultRewards {...rewards} />}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onSetup}>
          {t("dealSetup")}
        </button>
        <button type="button" className="btn-primary flex-[1.4]" disabled={busy} onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("chipAgain")}
        </button>
      </div>
    </div>
  );
}
