import { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Thermometer, 
  Droplets, 
  Sun, 
  Fan, 
  Activity, 
  Download, 
  Cpu, 
  Zap, 
  Play, 
  Square,
  ShieldCheck
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip 
} from 'recharts';

function calculateHeatIndex(T_celsius, RH) {
  if (T_celsius === null || RH === null) return null;
  const T = (T_celsius * 9) / 5 + 32;
  let HI = 0.5 * (T + 61.0 + ((T - 68.0) * 1.2) + (RH * 0.094));
  if (HI >= 80) {
    HI = -42.379 + 2.04901523 * T + 10.14333127 * RH - 0.22475541 * T * RH
         - 0.00683783 * T * T - 0.05481717 * RH * RH + 0.00122874 * T * T * RH
         + 0.00085282 * T * RH * RH - 0.00000199 * T * T * RH * RH;
  }
  return Number((((HI - 32) * 5) / 9).toFixed(1));
}

export default function EnvironmentalStation() {
  const [temp, setTemp] = useState(24.2);
  const [hum, setHum] = useState(48.0);
  const [light, setLight] = useState(65);
  const [fanActive, setFanActive] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [threshold, setThreshold] = useState(60);
  const [history, setHistory] = useState([]);
  const [connected, setConnected] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  const writerRef = useRef(null);
  const simIntervalRef = useRef(null);

  const processIncomingData = useCallback((t, h, l) => {
    setTemp(t);
    setHum(h);
    if (l !== undefined) setLight(l);

    const now = new Date().toLocaleTimeString('tr-TR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    setHistory(prev => [
      ...prev.slice(-20),
      { time: now, sicaklik: t, nem: h, isik: l !== undefined ? l : 50 }
    ]);
  }, []);

  const stopSimulation = useCallback(() => {
    setIsSimulating(false);
    if (simIntervalRef.current) clearInterval(simIntervalRef.current);
  }, []);

  const startSimulation = useCallback(() => {
    setIsSimulating(true);
    let curTemp = 24.0;
    let curHum = 52.0;

    simIntervalRef.current = setInterval(() => {
      curTemp = Number((curTemp + (Math.random() * 0.6 - 0.3)).toFixed(1));
      curHum = Number((curHum + (Math.random() * 2.0 - 1.0)).toFixed(1));
      const curLight = Math.floor(60 + Math.random() * 15);
      processIncomingData(curTemp, curHum, curLight);
    }, 2000);
  }, [processIncomingData]);

  const sendHardwareCommand = useCallback((state) => {
    setFanActive(state);
    if (writerRef.current) {
      writerRef.current.write(state ? "ACT_ON\n" : "ACT_OFF\n").catch((err) => {
        console.error('Komut iletim hatası:', err);
      });
    }
  }, []);

  const sendHardwareCommandRef = useRef(sendHardwareCommand);
  useEffect(() => {
    sendHardwareCommandRef.current = sendHardwareCommand;
  }, [sendHardwareCommand]);

  const connectSerial = async () => {
    try {
      if (isSimulating) stopSimulation();

      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 9600 });
      setConnected(true);

      const textEncoder = new TextEncoderStream();
      textEncoder.readable.pipeTo(port.writable);
      writerRef.current = textEncoder.writable.getWriter();

      const textDecoder = new TextDecoderStream();
      port.readable.pipeTo(textDecoder.writable);
      const reader = textDecoder.readable.getReader();

      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          reader.releaseLock();
          break;
        }
        if (value) {
          buffer += value;
          const lines = buffer.split('\n');
          buffer = lines.pop();

          for (const line of lines) {
            const clean = line.trim();
            if (clean.startsWith('{') && clean.endsWith('}')) {
              try {
                const parsed = JSON.parse(clean);
                processIncomingData(parsed.temp, parsed.hum, parsed.light);
              } catch {
                // Ignore parse errors
              }
            }
          }
        }
      }
    } catch (err) {
      console.error('Seri Port Hatası:', err);
      setConnected(false);
    }
  };

  useEffect(() => {
    if (!autoMode || hum === null) return;
    if (hum >= threshold && !fanActive) {
      sendHardwareCommandRef.current(true);
    } else if (hum < threshold - 4 && fanActive) {
      sendHardwareCommandRef.current(false);
    }
  }, [hum, autoMode, threshold, fanActive]);

  const exportTelemetry = () => {
    if (history.length === 0) return alert('İndirilecek telemetri kaydı yok.');
    const rows = [
      ['Zaman', 'Sıcaklık (°C)', 'Nem (%)', 'Işık (%)'],
      ...history.map(i => [i.time, i.sicaklik, i.nem, i.isik])
    ];
    const csvContent = rows.map(r => r.join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Telemetri_Verisi_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const heatIndex = calculateHeatIndex(temp, hum);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 lg:p-8 space-y-6 shadow-2xl">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-500/10 text-indigo-400 rounded-xl border border-indigo-500/20">
              <Cpu size={24} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-100 tracking-tight">
                Akıllı Çevre & Telemetri İstasyonu
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                W3C Web Serial Protokolü ile Çift Yönlü SCADA Otomasyon Paneli
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={isSimulating ? stopSimulation : startSimulation}
            disabled={connected}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
              isSimulating 
                ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
          >
            {isSimulating ? <Square size={14} /> : <Play size={14} />}
            {isSimulating ? 'Simülasyonu Durdur' : 'Test Simülatörü'}
          </button>

          <button
            onClick={exportTelemetry}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Download size={14} /> CSV Kaydet
          </button>

          <button
            onClick={connectSerial}
            disabled={connected}
            className={`flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shadow-lg ${
              connected
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/20'
            }`}
          >
            {connected ? <Activity size={15} className="animate-pulse" /> : <Zap size={15} />}
            {connected ? 'Arduino Bağlı' : 'Donanımı Bağla'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-950/80 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ortam Sıcaklığı</span>
            <div className="text-3xl font-black text-rose-400 mt-1">
              {temp !== null ? `${temp} °C` : '--.-'}
            </div>
            <span className="text-[10px] text-slate-500">Sensör: DHT11</span>
          </div>
          <div className="p-3 bg-rose-500/10 text-rose-400 rounded-xl">
            <Thermometer size={26} />
          </div>
        </div>

        <div className="bg-slate-950/80 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Bağıl Nem</span>
            <div className="text-3xl font-black text-sky-400 mt-1">
              {hum !== null ? `%${hum}` : '--.-'}
            </div>
            <span className="text-[10px] text-slate-500">Hedef: %40 - %60</span>
          </div>
          <div className="p-3 bg-sky-500/10 text-sky-400 rounded-xl">
            <Droplets size={26} />
          </div>
        </div>

        <div className="bg-slate-950/80 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Ortam Işığı</span>
            <div className="text-3xl font-black text-amber-400 mt-1">
              %{light}
            </div>
            <span className="text-[10px] text-slate-500">LDR 5mm + 10k Köprü</span>
          </div>
          <div className="p-3 bg-amber-500/10 text-amber-400 rounded-xl">
            <Sun size={26} />
          </div>
        </div>

        <div className="bg-slate-950/80 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Hissedilen Isı</span>
            <div className="text-3xl font-black text-indigo-400 mt-1">
              {heatIndex !== null ? `${heatIndex} °C` : '--.-'}
            </div>
            <span className="text-[10px] text-slate-500">NOAA Regresyon Modeli</span>
          </div>
          <div className="p-3 bg-indigo-500/10 text-indigo-400 rounded-xl">
            <ShieldCheck size={26} />
          </div>
        </div>
      </div>

      <div className="bg-slate-950/90 border border-slate-800/90 p-5 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Fan size={18} className={`text-indigo-400 ${fanActive ? 'animate-spin' : ''}`} />
              Donanım Aktüatörü (Havalandırma / D8 LED Kontrolü)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Nem kritik eşiği aştığında devreye giren kapalı çevrim otomasyon hattı
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setAutoMode(!autoMode)}
              className={`text-xs px-3.5 py-1.5 rounded-xl border font-bold transition cursor-pointer ${
                autoMode
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              {autoMode ? '● Otonom Mod devrede' : 'Manuel Mod'}
            </button>

            <button
              disabled={autoMode}
              onClick={() => sendHardwareCommand(!fanActive)}
              className={`text-xs px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
                fanActive
                  ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              } ${autoMode ? 'opacity-30 cursor-not-allowed' : ''}`}
            >
              {fanActive ? 'Fanı Durdur' : 'Fanı Çalıştır'}
            </button>
          </div>
        </div>

        {autoMode && (
          <div className="pt-3 border-t border-slate-900 flex flex-wrap items-center gap-4 text-xs">
            <span className="text-slate-400 font-medium">Otonom Eşik Değeri:</span>
            <input
              type="range"
              min="40"
              max="80"
              value={threshold}
              onChange={e => setThreshold(Number(e.target.value))}
              className="w-48 accent-indigo-500 cursor-pointer"
            />
            <span className="font-bold text-indigo-400">
              Nem %{threshold} üzerine çıktığında fan/LED otomatik tetiklenir
            </span>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-center text-xs">
          <span className="font-bold text-slate-400 uppercase tracking-wider">
            Zaman Serisi Canlı Telemetri Eğrisi
          </span>
          <span className="text-slate-500">Son 20 Ölçüm Döngüsü</span>
        </div>

        <div className="h-64 bg-slate-950 p-4 rounded-2xl border border-slate-800/80">
          {history.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-600 text-xs">
              Veri akışı bekleniyor. "Test Simülatörü"ne basarak hemen test edebilirsiniz.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <defs>
                  <linearGradient id="humGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#475569" tick={{ fontSize: 10 }} />
                <YAxis stroke="#475569" tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#020617', borderColor: '#1e293b', borderRadius: '12px' }} />
                <Area type="monotone" dataKey="nem" stroke="#38bdf8" strokeWidth={2} fill="url(#humGrad)" name="Bağıl Nem (%)" />
                <Area type="monotone" dataKey="sicaklik" stroke="#fb7185" strokeWidth={2} fillOpacity={0} name="Sıcaklık (°C)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}