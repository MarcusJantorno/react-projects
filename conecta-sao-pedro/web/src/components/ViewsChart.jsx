import { useEffect, useRef, useState } from 'react';
import { dateBR, plural } from '../lib/format';

const HEIGHT = 220;
const PAD = { top: 22, right: 8, bottom: 26, left: 44 };

// Escolhe marcas "redondas" para o eixo (0, 10, 20... em vez de 0, 7, 14...).
function axisTicks(max){
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
    const step = steps.find((value) => max / value <= 4) || Math.ceil(max / 4);
    const ticks = [];
    for(let value = 0; value < max + step; value += step){
        ticks.push(value);
        if(value >= max){
            break;
        }
    }
    return ticks;
}

// Coluna com o topo arredondado e a base reta, apoiada na linha de base.
function column(x, y, width, height){
    const radius = Math.min(4, width / 2, height);
    return `M${x},${y + height} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + width - radius} Q${x + width},${y} ${x + width},${y + radius} V${y + height} Z`;
}

// Gráfico de colunas de uma série só (por isso sem legenda: o título já diz o que é).
// Cada coluna mostra os números ao passar o dedo/mouse ou ao receber foco, e a tabela abaixo traz tudo.
//   items = [{ key, label, value, tip: [linhas], aria }]
export function BarChart({ title, subtitle, items, formatTick = (value) => value, formatValue = (value) => value, tableHead, tableRows }){
    const [active, setActive] = useState(null);
    const [width, setWidth] = useState(640);
    const plot = useRef(null);

    // O gráfico é desenhado na largura real do cartão (sem esticar), para os textos não encolherem no celular.
    useEffect(() => {
        const element = plot.current;
        if(!element || typeof ResizeObserver === 'undefined'){
            return undefined;
        }
        const observer = new ResizeObserver(([entry]) => {
            setWidth(Math.max(240, Math.round(entry.contentRect.width)));
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const innerWidth = width - PAD.left - PAD.right;
    const innerHeight = HEIGHT - PAD.top - PAD.bottom;
    const max = Math.max(1, ...items.map((item) => item.value));
    const ticks = axisTicks(max);
    const top = ticks[ticks.length - 1];
    const slot = innerWidth / items.length;
    const barWidth = Math.min(24, Math.max(2, slot - 2));
    const baseline = PAD.top + innerHeight;
    const scale = (value) => (value / top) * innerHeight;
    const peak = items.reduce((best, item, index) => (item.value > items[best].value ? index : best), 0);
    // Poucos itens: todos os rótulos cabem. Muitos: só o primeiro, o do meio e o último.
    const labelIndexes = items.length <= 8 ? items.map((item, index) => index) : [0, Math.floor(items.length / 2), items.length - 1];
    const current = active === null ? null : items[active];

    return (
        <figure className="chart card">
            <figcaption>
                <strong>{title}</strong>
                {subtitle && <span className="muted">{subtitle}</span>}
            </figcaption>
            <div className="chart__plot" ref={plot}>
                <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={`Gráfico de colunas: ${title}. ${subtitle || ''}`}>
                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line className="chart__grid" x1={PAD.left} x2={width - PAD.right} y1={baseline - scale(tick)} y2={baseline - scale(tick)} />
                            <text className="chart__tick" x={PAD.left - 8} y={baseline - scale(tick) + 4} textAnchor="end">{formatTick(tick)}</text>
                        </g>
                    ))}
                    {items.map((item, index) => {
                        const height = scale(item.value);
                        const x = PAD.left + index * slot + (slot - barWidth) / 2;
                        return (
                            <g key={item.key}>
                                {height > 0 && <path className={`chart__bar${active === index ? ' is-active' : ''}`} d={column(x, baseline - height, barWidth, height)} />}
                                {/* O valor do pico fica escrito no gráfico; nas pontas ele se alinha à coluna para não sair do cartão. */}
                                {index === peak && item.value > 0 && active !== index && (
                                    <text
                                        className="chart__value"
                                        x={index === items.length - 1 ? x + barWidth : index === 0 ? x : x + barWidth / 2}
                                        y={baseline - height - 6}
                                        textAnchor={index === items.length - 1 ? 'end' : index === 0 ? 'start' : 'middle'}
                                    >
                                        {formatValue(item.value)}
                                    </text>
                                )}
                                <rect
                                    className="chart__hit"
                                    x={PAD.left + index * slot}
                                    y={PAD.top}
                                    width={slot}
                                    height={innerHeight}
                                    tabIndex={0}
                                    role="img"
                                    aria-label={item.aria}
                                    onPointerEnter={() => setActive(index)}
                                    onPointerLeave={() => setActive(null)}
                                    onFocus={() => setActive(index)}
                                    onBlur={() => setActive(null)}
                                />
                            </g>
                        );
                    })}
                    {labelIndexes.map((index) => (
                        <text
                            key={index}
                            className="chart__tick"
                            x={PAD.left + index * slot + slot / 2}
                            y={HEIGHT - 6}
                            textAnchor={items.length <= 8 ? 'middle' : index === 0 ? 'start' : index === items.length - 1 ? 'end' : 'middle'}
                        >
                            {items[index].label}
                        </text>
                    ))}
                </svg>
                {current && (
                    <div className="chart__tip" style={{ left: `clamp(84px, ${((PAD.left + (active + 0.5) * slot) / width) * 100}%, calc(100% - 84px))` }} aria-hidden="true">
                        {current.tip.map((line, index) => (index === 0 ? <strong key={index}>{line}</strong> : <span key={index}>{line}</span>))}
                    </div>
                )}
            </div>
            <details className="chart__table">
                <summary>Ver os números em tabela</summary>
                <div className="table-wrap">
                    <table>
                        <thead>
                            <tr>{tableHead.map((cell) => <th key={cell}>{cell}</th>)}</tr>
                        </thead>
                        <tbody>
                            {tableRows.map((row) => (
                                <tr key={row[0]}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>
        </figure>
    );
}

// Visitas ao perfil por dia, no painel do comerciante.
export function ViewsChart({ series }){
    const total = series.reduce((sum, item) => sum + item.view, 0);
    return (
        <BarChart
            title="Visitas ao perfil por dia"
            subtitle={`Últimos ${series.length} dias · ${plural(total, 'visita', 'visitas')} no total`}
            items={series.map((item) => ({
                key: item.day,
                label: dateBR(item.day).slice(0, 5),
                value: item.view,
                tip: [plural(item.view, 'visita', 'visitas'), dateBR(item.day), plural(item.whatsapp, 'clique no WhatsApp', 'cliques no WhatsApp')],
                aria: `${dateBR(item.day)}: ${plural(item.view, 'visita', 'visitas')}`
            }))}
            tableHead={['Dia', 'Visitas', 'WhatsApp', 'Rotas', 'Ligações', 'Pedidos']}
            tableRows={[...series].reverse().map((item) => [dateBR(item.day), item.view, item.whatsapp, item.route, item.phone, item.order || 0])}
        />
    );
}
