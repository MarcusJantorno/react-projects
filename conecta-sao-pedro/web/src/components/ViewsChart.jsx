import { useEffect, useRef, useState } from 'react';
import { dateBR, plural } from '../lib/format';

const HEIGHT = 220;
const PAD = { top: 22, right: 8, bottom: 26, left: 36 };

// Escolhe marcas "redondas" para o eixo (0, 10, 20... em vez de 0, 7, 14...).
function axisTicks(max){
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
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

function shortDay(day){
    return dateBR(day).slice(0, 5);
}

// Visitas ao perfil por dia (uma série só, então sem legenda: o título já diz o que é).
// Cada coluna mostra os números ao passar o dedo/mouse ou ao receber foco, e a tabela abaixo traz tudo.
export function ViewsChart({ series }){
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
    const max = Math.max(1, ...series.map((item) => item.view));
    const ticks = axisTicks(max);
    const top = ticks[ticks.length - 1];
    const slot = innerWidth / series.length;
    const barWidth = Math.min(24, Math.max(2, slot - 2));
    const baseline = PAD.top + innerHeight;
    const scale = (value) => (value / top) * innerHeight;
    const peak = series.reduce((best, item, index) => (item.view > series[best].view ? index : best), 0);
    const total = series.reduce((sum, item) => sum + item.view, 0);
    const labelDays = [0, Math.floor(series.length / 2), series.length - 1];
    const current = active === null ? null : series[active];

    return (
        <figure className="chart card">
            <figcaption>
                <strong>Visitas ao perfil por dia</strong>
                <span className="muted">Últimos {series.length} dias · {plural(total, 'visita', 'visitas')} no total</span>
            </figcaption>
            <div className="chart__plot" ref={plot}>
                <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={`Gráfico de colunas: visitas ao perfil por dia nos últimos ${series.length} dias. Total de ${total}.`}>
                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line className="chart__grid" x1={PAD.left} x2={width - PAD.right} y1={baseline - scale(tick)} y2={baseline - scale(tick)} />
                            <text className="chart__tick" x={PAD.left - 8} y={baseline - scale(tick) + 4} textAnchor="end">{tick}</text>
                        </g>
                    ))}
                    {series.map((item, index) => {
                        const height = scale(item.view);
                        const x = PAD.left + index * slot + (slot - barWidth) / 2;
                        return (
                            <g key={item.day}>
                                {height > 0 && <path className={`chart__bar${active === index ? ' is-active' : ''}`} d={column(x, baseline - height, barWidth, height)} />}
                                {index === peak && item.view > 0 && (
                                    <text className="chart__value" x={x + barWidth / 2} y={baseline - height - 6} textAnchor="middle">{item.view}</text>
                                )}
                                <rect
                                    className="chart__hit"
                                    x={PAD.left + index * slot}
                                    y={PAD.top}
                                    width={slot}
                                    height={innerHeight}
                                    tabIndex={0}
                                    role="img"
                                    aria-label={`${dateBR(item.day)}: ${plural(item.view, 'visita', 'visitas')}`}
                                    onPointerEnter={() => setActive(index)}
                                    onPointerLeave={() => setActive(null)}
                                    onFocus={() => setActive(index)}
                                    onBlur={() => setActive(null)}
                                />
                            </g>
                        );
                    })}
                    {labelDays.map((index) => (
                        <text key={index} className="chart__tick" x={PAD.left + index * slot + slot / 2} y={HEIGHT - 6} textAnchor={index === 0 ? 'start' : index === series.length - 1 ? 'end' : 'middle'}>
                            {shortDay(series[index].day)}
                        </text>
                    ))}
                </svg>
                {current && (
                    <div className="chart__tip" style={{ left: `clamp(84px, ${((PAD.left + (active + 0.5) * slot) / width) * 100}%, calc(100% - 84px))` }} aria-hidden="true">
                        <strong>{plural(current.view, 'visita', 'visitas')}</strong>
                        <span>{dateBR(current.day)}</span>
                        <span>{plural(current.whatsapp, 'clique no WhatsApp', 'cliques no WhatsApp')}</span>
                    </div>
                )}
            </div>
            <details className="chart__table">
                <summary>Ver os números em tabela</summary>
                <div className="table-wrap">
                    <table>
                        <thead>
                            <tr><th>Dia</th><th>Visitas</th><th>WhatsApp</th><th>Rotas</th><th>Ligações</th></tr>
                        </thead>
                        <tbody>
                            {[...series].reverse().map((item) => (
                                <tr key={item.day}>
                                    <td>{dateBR(item.day)}</td><td>{item.view}</td><td>{item.whatsapp}</td><td>{item.route}</td><td>{item.phone}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>
        </figure>
    );
}
