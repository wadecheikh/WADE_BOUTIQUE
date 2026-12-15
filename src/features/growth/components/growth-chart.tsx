"use client";

import { useId, useMemo, useState } from "react";
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/features/patients/labels";
import { GAP_BREAK_DAYS, type AxisData, type AxisMode, type ChartModel, type PlotPoint } from "@/features/growth/model";

const nf = (digits: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits });

export function formatZ(z: number | null): string {
  if (z === null) return "—";
  const s = nf(2).format(Math.abs(z));
  return z < 0 ? `−${s}` : z > 0 ? `+${s}` : s;
}

export function formatPercentile(p: number | null): string {
  return p === null ? "—" : `${nf(1).format(p)}e`;
}

/** Graduations régulières de l'axe des valeurs (pas de 1, 2 ou 5 × 10ⁿ, au plus 7 graduations). */
export function niceScale(values: number[]): { ticks: number[] } {
  if (values.length === 0) return { ticks: [0, 1] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1e-6);
  let step = 1;
  for (const base of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]) {
    step = base;
    if (span / base <= 6) break;
  }
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Number(t.toFixed(6)));
  if (ticks.length < 2) ticks.push(Number((lo + step).toFixed(6)));
  return { ticks };
}

/** Graduations lisibles de l'axe des âges (jours) : semaines, mois ou années. */
export function ageTicks(domain: [number, number]): { ticks: number[]; format: (days: number) => string } {
  const span = domain[1] - domain[0];
  const month = 30.4375;
  let step: number;
  let format: (d: number) => string;
  if (span <= 120) {
    step = span <= 42 ? 7 : 14;
    format = (d) => `${Math.round(d / 7)} sem`;
  } else if (span <= 900) {
    step = month * (span <= 400 ? 1 : 3);
    format = (d) => `${Math.round(d / month)} mois`;
  } else {
    step = month * 12;
    format = (d) => `${Math.round(d / (month * 12))} an${Math.round(d / (month * 12)) > 1 ? "s" : ""}`;
  }
  const ticks: number[] = [];
  for (let t = Math.ceil(domain[0] / step) * step; t <= domain[1]; t += step) ticks.push(Number(t.toFixed(4)));
  const signed = (d: number) => (d < 0 ? `−${format(-d)}` : format(d));
  return { ticks, format: signed };
}

function PointTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const point = payload?.find((p) => (p.payload as PlotPoint | undefined)?.key)?.payload as PlotPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="bg-popover text-popover-foreground max-w-xs rounded-lg border p-3 text-sm shadow-md">
      <p className="font-medium">
        {formatDate(point.date)} · {point.valueLabel}
      </p>
      <p className="text-muted-foreground">{point.ageLabel}</p>
      <p className="text-muted-foreground">{point.original}</p>
      {point.zScore !== null ? (
        <p>
          z-score {formatZ(point.zScore)} · percentile {formatPercentile(point.percentile)}
        </p>
      ) : (
        <p>{point.statusLabel}</p>
      )}
      {point.reference ? (
        <p className="text-muted-foreground">
          {point.reference}
          {point.recordState ? ` · ${point.recordState}` : ""}
        </p>
      ) : null}
      {point.flags.map((f) => (
        <p key={f} className="font-medium">
          ⚠ {f}
        </p>
      ))}
    </div>
  );
}

/** Point du patient : rond plein ; triangle creux pour une valeur à vérifier (forme + libellé, jamais la couleur seule). */
function PointShape(props: { cx?: number; cy?: number; payload?: PlotPoint }) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined) return null;
  if (payload && payload.flags.length > 0) {
    return (
      <path
        d={`M ${cx} ${cy - 7} L ${cx + 6.5} ${cy + 5} L ${cx - 6.5} ${cy + 5} Z`}
        fill="var(--background)"
        stroke="var(--growth-patient)"
        strokeWidth={2}
      />
    );
  }
  return <circle cx={cx} cy={cy} r={4.5} fill="var(--growth-patient)" stroke="var(--background)" strokeWidth={2} />;
}

/** Les lignes (référence, tracé du patient) n'ont pas de symbole : seuls les points du patient sont survolables. */
function NoSymbol() {
  return <g />;
}

function EndLabel({ cx, cy, text }: { cx?: number; cy?: number; text: string }) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <text x={cx + 6} y={cy} dominantBaseline="middle" fontSize={11} fill="var(--muted-foreground)">
      {text}
    </text>
  );
}

function lineDash(z: number): string | undefined {
  if (z === 0) return undefined;
  return Math.abs(z) >= 3 ? "2 4" : "6 4";
}

export function GrowthChart({ model }: { model: ChartModel }) {
  const ids = useId();
  const [axis, setAxis] = useState<AxisMode>("chronological");
  const data: AxisData = (axis === "corrected" ? model.axes.corrected : null) ?? model.axes.chronological;
  const labels = useMemo(() => [...new Set(data.lines.map((l) => l.label))], [data.lines]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showLines, setShowLines] = useState(true);
  const age = model.xKind === "age";
  const ticks = age ? ageTicks(data.domain) : null;
  const visibleLines = showLines ? data.lines.filter((l) => !hidden.has(l.label)) : [];
  const yScale = niceScale([...data.points.map((p) => p.y), ...visibleLines.flatMap((l) => l.points.map((p) => p.y))]);
  const xLabel = age ? (axis === "corrected" ? "Âge corrigé" : "Âge chronologique") : "Longueur ou taille (cm)";

  const toggle = (label: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return (
    <div className="growth-viz grid gap-4">
      <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm print:hidden">
        <legend className="sr-only">Options d&apos;affichage : {model.title}</legend>
        {model.axes.corrected ? (
          <span className="flex flex-wrap gap-3" role="radiogroup" aria-label="Axe des âges">
            {(["chronological", "corrected"] as const).map((mode) => (
              <label key={mode} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name={`${ids}-axis`}
                  className="size-5"
                  checked={axis === mode}
                  onChange={() => setAxis(mode)}
                />
                {mode === "chronological" ? "Âge chronologique" : "Âge corrigé"}
              </label>
            ))}
          </span>
        ) : null}
        {labels.length > 0 ? (
          <>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="size-5"
                checked={showLines}
                onChange={(e) => setShowLines(e.target.checked)}
              />
              Lignes de référence
            </label>
            {showLines
              ? labels.map((label) => (
                  <label key={label} className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={!hidden.has(label)}
                      onChange={() => toggle(label)}
                    />
                    {label}
                  </label>
                ))
              : null}
          </>
        ) : null}
      </fieldset>

      {data.points.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune mesure à afficher sur cette courbe.</p>
      ) : (
        <div
          className="h-80 w-full print:h-72"
          role="img"
          aria-label={`${model.title} : ${data.points.length} mesure(s) ; valeurs détaillées dans le tableau ci-dessous.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 92, bottom: 24, left: 8 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis
                type="number"
                dataKey="x"
                domain={data.domain}
                ticks={ticks?.ticks}
                tickFormatter={ticks ? ticks.format : (v: number) => nf(0).format(v)}
                stroke="var(--muted-foreground)"
                fontSize={12}
                label={{
                  value: xLabel,
                  position: "insideBottom",
                  offset: -16,
                  fill: "var(--muted-foreground)",
                  fontSize: 12,
                }}
              />
              <YAxis
                type="number"
                dataKey="y"
                domain={[yScale.ticks[0]!, yScale.ticks[yScale.ticks.length - 1]!]}
                ticks={yScale.ticks}
                stroke="var(--muted-foreground)"
                fontSize={12}
                width={56}
                tickFormatter={(v: number) => nf(1).format(v)}
                label={{
                  value: model.yUnit,
                  angle: -90,
                  position: "insideLeft",
                  fill: "var(--muted-foreground)",
                  fontSize: 12,
                }}
              />
              {visibleLines.flatMap((l) => [
                <Scatter
                  key={l.key}
                  data={l.points}
                  dataKey="y"
                  line={{
                    stroke: "var(--growth-reference)",
                    strokeWidth: l.z === 0 ? 1.5 : 1,
                    strokeDasharray: lineDash(l.z),
                  }}
                  lineType="joint"
                  shape={NoSymbol}
                  tooltipType="none"
                  isAnimationActive={false}
                />,
                <Scatter
                  key={`${l.key}-label`}
                  data={[l.points[l.points.length - 1]!]}
                  dataKey="y"
                  shape={(props: { cx?: number; cy?: number }) => <EndLabel {...props} text={l.label} />}
                  tooltipType="none"
                  isAnimationActive={false}
                />,
              ])}
              {data.segments.map((segment, i) =>
                segment.length > 1 ? (
                  <Scatter
                    key={`segment-${i}`}
                    data={segment}
                    dataKey="y"
                    line={{ stroke: "var(--growth-patient)", strokeWidth: 2 }}
                    lineType="joint"
                    shape={NoSymbol}
                    tooltipType="none"
                    isAnimationActive={false}
                  />
                ) : null,
              )}
              <Scatter
                data={data.points}
                dataKey="y"
                name="Mesures du patient"
                className="growth-patient-points"
                shape={PointShape}
                isAnimationActive={false}
              />
              <Tooltip content={PointTooltip} cursor={false} isAnimationActive={false} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}

      {data.linesNote ? <p className="text-muted-foreground text-sm">{data.linesNote}</p> : null}
      {data.breaks.gap ? (
        <p className="text-muted-foreground text-sm">
          Tracé interrompu là où deux mesures sont séparées de plus de {GAP_BREAK_DAYS} jours.
        </p>
      ) : null}
      {data.breaks.reference ? (
        <p className="text-muted-foreground text-sm">
          Tracé interrompu à chaque changement de référence (ou de point sans référence) : voir la colonne « Référence
          et calcul ».
        </p>
      ) : null}

      {data.points.length > 0 ? <PointsTable points={data.points} yUnit={model.yUnit} /> : null}
    </div>
  );
}

export function PointsTable({ points, yUnit }: { points: PlotPoint[]; yUnit: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Âge</TableHead>
          <TableHead>Valeur ({yUnit})</TableHead>
          <TableHead>Saisie d&apos;origine</TableHead>
          <TableHead>z-score</TableHead>
          <TableHead>Percentile</TableHead>
          <TableHead>Référence et calcul</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {points.map((p) => (
          <TableRow key={p.key}>
            <TableCell className="whitespace-nowrap">{formatDate(p.date)}</TableCell>
            <TableCell>{p.ageLabel}</TableCell>
            <TableCell className="whitespace-nowrap">{p.valueLabel}</TableCell>
            <TableCell>{p.original}</TableCell>
            <TableCell className="tabular-nums">{formatZ(p.zScore)}</TableCell>
            <TableCell className="tabular-nums">{formatPercentile(p.percentile)}</TableCell>
            <TableCell className="min-w-56 whitespace-normal">
              {p.reference ? `${p.reference} — ${p.statusLabel}` : p.statusLabel}
              {p.recordState ? ` (${p.recordState})` : ""}
              {p.flags.map((f) => (
                <span key={f} className="mt-1 block font-medium">
                  ⚠ {f}
                </span>
              ))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
