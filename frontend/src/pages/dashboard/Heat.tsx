import { useMemo, useState } from 'react';
import DataGate from '../../components/DataGate';
import DataTable from '../../components/DataTable';
import type { DataColumn } from '../../components/DataTable';
import { ConceptMap, BarRow, heatColor, greenColor } from '../../components/charts/Visuals';
import { EmptyState, PageHeader, Panel, Pill, Segmented } from '../../components/ui';
import { getWards } from '../../data/api';
import { GRID_COLS, GRID_ROWS } from '../../data/realApi';
import { useAsync } from '../../lib/useAsync';
import type { Priority } from '../../types';

type Measure = 'temp' | 'canopy';
type Filter = 'all' | Priority;

interface Ward {
  id: string;
  name: string;
  tempC: number;
  canopyPct: number;
  priority: Priority;
  wardNo: number;
  col: number;
  row: number;
  impact: number;
  climate: number;
  risk_band: string;
  evidence_status: string;
  flood: number;
  heat: number;
  green: number;
  carbon: number;
  green_verified: boolean;
  built_pct: number;
  veg_pct: number;
  night_lst: number;
}

function safeTemp(temp: number | undefined): number {
  return typeof temp === 'number' && isFinite(temp) ? temp : 0;
}

/** Signed gap to the city average, rounded before the sign is chosen so -0.04 reads +0.0, not −0.0. */
function formatGap(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  const sign = rounded < 0 ? '−' : '+';
  return `${sign}${Math.abs(rounded).toFixed(1)}°C`;
}

function safeCanopy(canopy: number | undefined): number {
  return typeof canopy === 'number' && isFinite(canopy) ? canopy : 0;
}

function safePriority(p: Priority | undefined): Priority {
  return p === 'high' || p === 'med' || p === 'low' ? p : 'low';
}

function safeNum(n: number | undefined, fallback = 0): number {
  return typeof n === 'number' && isFinite(n) ? n : fallback;
}

/** Signed gap to the city average; values that round to zero show no sign. */
function fmtGap(gap: number): string {
  const rounded = Math.round(gap * 10) / 10;
  if (rounded === 0) return '0.0°';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}°`;
}

export default function Heat() {
  const state = useAsync(getWards);
  const [measure, setMeasure] = useState<'temp' | 'canopy'>('temp');
  const [filter, setFilter] = useState<'all' | Priority>('all');
  // The selection is kept when a filter hides its tile: the details panel still shows it.
  const [selected, setSelected] = useState<string | null>(null);

  const wards = useMemo(() => (state.data ?? []) as Ward[], [state.data]);

  const rows = useMemo(() => {
    const w = state.data ?? [];
fix/bug-list-maps-tables-aq
    const f = filter === 'all' ? w : w.filter((x) => safePriority(x.priority) === filter);
    return [...f].sort((a, b) => (sort === 'hottest'
      ? safeTemp(b.tempC) - safeTemp(a.tempC)
      : safeCanopy(a.canopyPct) - safeCanopy(b.canopyPct)));
  }, [state.data, filter, sort]);

  // Pick a default ward once. Filters only change what is listed, never the selection.
  useEffect(() => {
    if (selected == null && wards.length > 0) setSelected(wards[0].id);
  }, [wards, selected]);

  const maxT = useMemo(() => {
    const temps = wards.map((w) => safeTemp(w.tempC)).filter((t) => t > 0);
    return temps.length > 0 ? Math.max(...temps) : 42;
  }, [wards]);

    return filter === 'all' ? w : w.filter((x) => safePriority(x.priority) === filter);
  }, [state.data, filter]);
 main

  const selectedWard = useMemo(() => wards.find((w) => w.id === selected) ?? null, [wards, selected]);

  return (
    <>
      <PageHeader
        eyebrow="Urban heat"
        title="Heat"
        lede="Wards ranked by night surface temperature (the pipeline's only heat input), with the gap to the city average and satellite-measured vegetation share."
        badge={<Pill tone="low">Satellite cube</Pill>}
      />
      <DataGate state={state}>
        {(wards) => {
          const safeWards = wards as Ward[];
          const sel = selectedWard;
          const lsts = safeWards.map((w) => safeTemp(w.tempC)).filter((t) => t > 0);
          const CITY_AVG_TEMP = lsts.length ? lsts.reduce((a, b) => a + b, 0) / lsts.length : 0;
          const maxT = Math.max(...lsts, 1);

          return (
            <>
              <div className="toolbar">
                <Segmented<'temp' | 'canopy'>
                  label="Map measure"
                  value={measure}
                  onChange={setMeasure}
                  options={[{ value: 'temp', label: 'Night LST' }, { value: 'canopy', label: 'Tree cover' }]}
                />
                <Segmented<'all' | Priority>
                  label="Filter by priority"
                  value={filter}
                  onChange={setFilter}
                  options={[{ value: 'all', label: 'All' }, { value: 'high', label: 'High' }, { value: 'med', label: 'Medium' }, { value: 'low', label: 'Low' }]}
                />
              </div>

              <div className="two-col two-col--map">
                <Panel title={measure === 'temp' ? 'Night LST by ward (°C)' : 'Vegetation share by ward (%)'}>
                  <ConceptMap
                    cols={GRID_COLS}
                    rows={GRID_ROWS}
                    ariaLabel="Ward tiles. Select a ward to see details."
                    selectedId={selected}
                    onSelect={setSelected}
                    tiles={safeWards.map((w) => ({
                      id: w.id,
                      label: w.name,
                      display: measure === 'temp' ? `${safeTemp(w.tempC).toFixed(1)}°C` : `${safeCanopy(w.canopyPct)}%`,
                      color: measure === 'temp'
                        ? heatColor(safeTemp(w.tempC), 15, 25)
                        : greenColor(safeCanopy(w.canopyPct), 0, 100),
                      col: safeNum(w.col),
                      row: safeNum(w.row),
                      hidden: !rows.some((r) => r.id === w.id),
                      darkText: measure === 'temp' ? safeTemp(w.tempC) < 39 : safeCanopy(w.canopyPct) < 18,
                    }))}
                      />
fix/bug-list-layout
                  <p className="legend"><span className="legend__ramp" data-measure={measure} />{measure === 'temp' ? 'Cooler (15°C) to hotter (25°C), night LST' : 'Less cover (0%) to 60% or more cover, satellite'}</p>

                  <p className="legend"><span className="legend__ramp" data-measure={measure} />{measure === 'temp' ? 'Cooler (15°C) to hotter (25°C), night LST' : 'Less cover (0%) to more cover (100%), satellite'}</p>
               main
                </Panel>

                <Panel title={sel ? sel.name : 'Ward details'}>
                  {sel ? (
                    <div className="detail">
                      <Pill tone={safePriority(sel.priority)} />
                      <dl className="mlist">
                        <div><dt>Night LST</dt><dd>{safeTemp(sel.tempC).toFixed(1)}°C</dd></div>
fix/bug-list-layout
                        <div><dt>Against city average ({CITY_AVG_TEMP.toFixed(1)}°C)</dt><dd>{fmtGap(safeTemp(sel.tempC) - CITY_AVG_TEMP)}C</dd></div>

                        <div><dt>Against city average ({CITY_AVG_TEMP.toFixed(1)}°C)</dt><dd>{formatGap(safeTemp(sel.tempC) - CITY_AVG_TEMP)}</dd></div>
 main
                        <div><dt>Vegetation</dt><dd>{safeCanopy(sel.canopyPct)}%</dd></div>
                      </dl>
                      <p className="note">Hotter wards with low vegetation are usually the strongest candidates for planting and cool roofs.</p>
                    </div>
                  ) : (
                    <EmptyState title="Select a ward" text="Choose a tile on the map to see its figures." />
                  )}
                </Panel>
              </div>

              <Panel
                title="Wards ranked"
                note={`Night LST (satellite cube). City average ${CITY_AVG_TEMP.toFixed(1)}°C. Click a column heading to sort.`}
              >
                <DataTable<Ward>
                  rows={rows}
                  rowKey={(w) => w.id}
                  rowClass={(w) => (w.id === selected ? 'is-sel' : '')}
                  searchText={(w) => `${w.name} ${w.wardNo}`}
                  searchLabel="Search wards"
                  defaultSortKey="temp"
                  emptyText="No wards match this filter."
                  columns={[
                    { key: 'ward', label: 'Ward', sortValue: (w) => w.name, render: (w) => <button type="button" className="linkbtn" onClick={() => setSelected(w.id)}>{w.name}</button> },
                    {
                      key: 'temp',
                      label: 'Night LST',
                      sortValue: (w) => safeTemp(w.tempC),
                      render: (w) => (
                        <BarRow
                          label={w.name}
                          value={Math.max(0, safeTemp(w.tempC) - 14)}
                          max={Math.max(maxT - 14, 1)}
                          display={`${safeTemp(w.tempC).toFixed(1)}°`}
                          color={heatColor(safeTemp(w.tempC), 15, 25)}
                        />
                      ),
                    },
                    { key: 'gap', label: 'vs city average', numeric: true, sortValue: (w) => safeTemp(w.tempC) - CITY_AVG_TEMP, render: (w) => fmtGap(safeTemp(w.tempC) - CITY_AVG_TEMP) },
                    { key: 'canopy', label: 'Vegetation', numeric: true, sortValue: (w) => safeCanopy(w.canopyPct), render: (w) => `${safeCanopy(w.canopyPct)}%` },
                    { key: 'priority', label: 'Priority', sortValue: (w) => ({ high: 0, med: 1, low: 2 })[safePriority(w.priority)], render: (w) => <Pill tone={safePriority(w.priority)} /> },
                  ] as DataColumn<Ward>[]}
                />
              </Panel>
            </>
          );
        }}
      </DataGate>
    </>
  );
}