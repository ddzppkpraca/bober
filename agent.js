import 'dotenv/config';
import si from 'systeminformation';
const api = process.env.API_BASE_URL;
const token = process.env.METRICS_INGEST_TOKEN;
const interval = Math.max(30, Number(process.env.METRICS_INTERVAL_SECONDS || 60))*1000;
if (!api || !token) throw new Error('Set API_BASE_URL and METRICS_INGEST_TOKEN');
async function report() {
  try {
    const [load, mem] = await Promise.all([si.currentLoad(), si.mem()]);
    const body = {
      cpuPercent: Number(load.currentLoad.toFixed(2)),
      memoryPercent: Number((mem.active / mem.total * 100).toFixed(2)),
      memoryUsedMb: Math.round(mem.active/1024/1024),
      memoryTotalMb: Math.round(mem.total/1024/1024),
      hostName: (await si.osInfo()).hostname
    };
    const r = await fetch(`${api}/api/metrics`, { method:'POST', headers:{'Content-Type':'application/json','X-Metrics-Token':token}, body:JSON.stringify(body) });
    if (!r.ok) console.error('Metrics upload failed:', r.status, await r.text());
  } catch (e) { console.error('Metrics agent error:', e.message); }
}
await report();
setInterval(report, interval);
