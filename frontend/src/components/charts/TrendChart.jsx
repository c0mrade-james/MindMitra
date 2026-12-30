import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useTheme } from '../../contexts/ThemeContext';

/**
 * Reusable line chart for anything score-over-time: mood trend, PHQ-9/GAD-7
 * progress, etc. Used by the student assessment history and the admin
 * analytics dashboard, so the visual language stays consistent app-wide.
 */
const TrendChart = ({ data, dataKey, xKey = 'date', color, height = 220, yDomain }) => {
  const { isDark } = useTheme();

  if (!data || data.length === 0) {
    return <p className="text-sm text-teal-600/60 dark:text-sage-300 py-10 text-center">Not enough data yet to show a trend.</p>;
  }

  const axisTick = { fontSize: 11, fill: isDark ? '#88aaa4' : '#1F4B43' };
  const axisLine = { stroke: isDark ? 'rgba(255,255,255,0.1)' : '#1F4B4333' };
  const tooltipStyle = isDark
    ? {
        backgroundColor: '#12212a',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 12,
        color: '#e3efec',
      }
    : undefined;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? 'rgba(255,255,255,0.06)' : '#1F4B4310'} />
        <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={axisLine} />
        <YAxis tick={axisTick} tickLine={false} axisLine={axisLine} domain={yDomain} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={isDark ? { color: '#aec8c3' } : undefined} itemStyle={isDark ? { color: '#e3efec' } : undefined} />
        <Line type="monotone" dataKey={dataKey} stroke={color || (isDark ? '#88aaa4' : '#1F4B43')} strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default TrendChart;
