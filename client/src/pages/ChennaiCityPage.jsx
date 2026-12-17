import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  Info,
  Layers,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Siren,
  TrafficCone,
  Zap
} from 'lucide-react';
import { API_BASE, chennaiApi } from '../api/client.js';

const CONGESTION_COLORS = {
  GREEN: '#10B981',
  YELLOW: '#F59E0B',
  ORANGE: '#F97316',
  RED: '#EF4444',
  GREY: '#64748B'
};

const RISK_COLORS = {
  PRIORITY_REVIEW: '#EF4444',
  VERIFY_FIRST: '#F59E0B',
  MONITOR: '#10B981',
  CANNOT_ASSESS: '#64748B'
};

const DEFAULT_CHENNAI_HUBS = [
  { id: 'anna-salai', name: 'Anna Salai', subtitle: 'Mount Road — Gemini Circle to Saidapet Corridor', isPriorityCorridor: true },
  { id: 'guindy', name: 'Guindy', subtitle: 'Kathipara Flyover, Sardar Patel Rd & SIDCO', isPriorityCorridor: false },
  { id: 't-nagar', name: 'T. Nagar', subtitle: 'Usman Rd, Panagal Park & Pondy Bazaar', isPriorityCorridor: false },
  { id: 'anna-nagar', name: 'Anna Nagar', subtitle: 'Anna Nagar Roundtana & 2nd Avenue', isPriorityCorridor: false },
  { id: 'koyambedu', name: 'Koyambedu', subtitle: 'CMBT / Jawaharlal Nehru 100ft Inner Ring Rd', isPriorityCorridor: false },
  { id: 'ambattur', name: 'Ambattur', subtitle: 'CTH Road & Ambattur Industrial Estate', isPriorityCorridor: false },
  { id: 'velachery', name: 'Velachery', subtitle: 'Velachery Bypass Rd & Vijayanagar Junction', isPriorityCorridor: false },
  { id: 'porur', name: 'Porur', subtitle: 'Mount–Poonamallee High Rd & Arcot Rd Jn', isPriorityCorridor: false }
];

export default function ChennaiCityPage() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const gpsWatchRef = useRef(null);
  const dataRef = useRef(null);

  const [mapReady, setMapReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeHubId, setActiveHubId] = useState('anna-salai');
  const [cityData, setCityData] = useState(null);
  const [colorMode, setColorMode] = useState('traffic'); // traffic | risk | maxspeed

  const [layersVisible, setLayersVisible] = useState({
    flowTiles: true,
    trafficSignals: true,
    liveTraffic: true,
    incidents: true,
    safetyRisk: true,
    speedLimits: true,
    schoolsHospitals: true,
    calmingAndRoundabouts: true,
    gpsLocation: false
  });
  const [incidentFilter, setIncidentFilter] = useState('ALL');
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const [secondsToRefresh, setSecondsToRefresh] = useState(180);
  const [flowTileEpoch, setFlowTileEpoch] = useState(0);

  const [activeTab, setActiveTab] = useState('inspector'); // inspector | incidents | provider
  const [selectedRoadReport, setSelectedRoadReport] = useState(null);
  const [selectedSignalReport, setSelectedSignalReport] = useState(null);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [simulateSignalDemo, setSimulateSignalDemo] = useState(false);
  const [lastClickedSignal, setLastClickedSignal] = useState(null);

  const [speedValidation, setSpeedValidation] = useState(null);
  const [gpsCoord, setGpsCoord] = useState(null);
  const [gpsError, setGpsError] = useState(null);

  // Crowdsourced incident form state
  const [incForm, setIncForm] = useState({
    incidentType: 'ROAD_OBSTRUCTION',
    severity: 'MODERATE',
    title: '',
    description: '',
    roadName: '',
    latitude: 13.0569,
    longitude: 80.2522
  });
  const [submittingInc, setSubmittingInc] = useState(false);
  const [incMsg, setIncMsg] = useState(null);

  dataRef.current = cityData;

  const loadViewport = async ({ hubId = activeHubId, lat = null, lng = null, refresh = false, recordSamples = false } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const params = hubId ? { hub: hubId, refresh, recordSamples } : { lat, lng, radius: 1050, refresh, recordSamples };
      const res = await chennaiApi.viewport(params);
      setCityData(res);
      if (res.center) {
        setIncForm((f) => ({
          ...f,
          latitude: Number(res.center.lat.toFixed(5)),
          longitude: Number(res.center.lng.toFixed(5))
        }));
      }
      if (mapRef.current && res.center) {
        mapRef.current.flyTo({ center: [res.center.lng, res.center.lat], zoom: 14.8, duration: 750 });
      }
      const valRes = await chennaiApi.speedValidation().catch(() => null);
      if (valRes?.validation) setSpeedValidation(valRes.validation);
      setSecondsToRefresh(res.trafficProvider?.cacheTtlSeconds || 180);
      if (refresh) setFlowTileEpoch((n) => n + 1);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadViewport({ hubId: 'anna-salai' });
  }, []);

  // Periodic automatic traffic refresh respecting provider cache TTL (180s)
  useEffect(() => {
    if (!autoRefreshEnabled) return undefined;
    const t = setInterval(() => {
      setSecondsToRefresh((prev) => (prev <= 0 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [autoRefreshEnabled]);

  useEffect(() => {
    if (!autoRefreshEnabled || secondsToRefresh > 0 || loading) return;
    loadViewport({ hubId: activeHubId, refresh: true });
  }, [autoRefreshEnabled, secondsToRefresh, loading, activeHubId]);

  // Re-evaluate simulated signal demo timer only when toggle explicitly enabled
  useEffect(() => {
    if (!simulateSignalDemo || !lastClickedSignal) return undefined;
    const t = setInterval(async () => {
      try {
        const res = await chennaiApi.inspectSignal({
          signal: lastClickedSignal,
          roads: dataRef.current?.layers?.roads || [],
          osmFeatures: dataRef.current?.layers || {},
          simulatePhaseDemo: true
        });
        setSelectedSignalReport(res.signal);
      } catch {
        // Ignore poll issue
      }
    }, 2000);
    return () => clearInterval(t);
  }, [simulateSignalDemo, lastClickedSignal]);

  // Initialize MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors (ODbL 1.0)'
          }
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm',
            paint: { 'raster-brightness-max': 0.65, 'raster-saturation': -0.35 }
          }
        ]
      },
      center: [80.2522, 13.0569],
      zoom: 14.6
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      map.addSource('ch-roads-unmonitored', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-roads-unmonitored-line',
        type: 'line',
        source: 'ch-roads-unmonitored',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'strokeColor'],
          'line-width': ['match', ['get', 'roadClass'], 'trunk', 3.2, 'primary', 2.6, 'secondary', 2.0, 1.5],
          'line-dasharray': [2, 2],
          'line-opacity': 0.5
        }
      });

      map.addSource('ch-roads', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-roads-line',
        type: 'line',
        source: 'ch-roads',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'strokeColor'],
          'line-width': ['match', ['get', 'roadClass'], 'trunk', 6.0, 'primary', 5.0, 'secondary', 4.0, 2.8],
          'line-opacity': 0.95
        }
      });

      map.addSource('ch-pois', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-pois-circle',
        type: 'circle',
        source: 'ch-pois',
        paint: {
          'circle-radius': 6,
          'circle-color': ['get', 'poiColor'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0b1220'
        }
      });

      map.addSource('ch-signals', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-signals-circle',
        type: 'circle',
        source: 'ch-signals',
        paint: {
          'circle-radius': 7.5,
          'circle-color': '#22D3EE',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#0F172A'
        }
      });

      map.addSource('ch-incidents', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-incidents-circle',
        type: 'circle',
        source: 'ch-incidents',
        paint: {
          'circle-radius': 9,
          'circle-color': ['get', 'incColor'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF'
        }
      });

      map.addSource('ch-gps', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'ch-gps-dot',
        type: 'circle',
        source: 'ch-gps',
        paint: {
          'circle-radius': 9,
          'circle-color': '#38BDF8',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#FFFFFF'
        }
      });

      map.on('mouseenter', 'ch-roads-line', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'ch-roads-line', () => (map.getCanvas().style.cursor = ''));
      map.on('mouseenter', 'ch-roads-unmonitored-line', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'ch-roads-unmonitored-line', () => (map.getCanvas().style.cursor = ''));
      map.on('mouseenter', 'ch-signals-circle', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'ch-signals-circle', () => (map.getCanvas().style.cursor = ''));

      // Click any traffic signal marker
      map.on('click', 'ch-signals-circle', async (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const parsedSignal = JSON.parse(feat.properties.rawJson);
        setLastClickedSignal(parsedSignal);
        setSelectedRoadReport(null);
        setActiveTab('inspector');
        setInspectBusy(true);
        try {
          const res = await chennaiApi.inspectSignal({
            signal: parsedSignal,
            roads: dataRef.current?.layers?.roads || [],
            osmFeatures: dataRef.current?.layers || {},
            simulatePhaseDemo: false
          });
          setSimulateSignalDemo(false);
          setSelectedSignalReport(res.signal);
        } catch (err) {
          setError(err.message);
        } finally {
          setInspectBusy(false);
        }
      });

      // Click any mapped Chennai road (monitored or unmonitored) -> retrieve on-demand traffic speed
      const handleRoadClick = async (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const parsedRoad = JSON.parse(feat.properties.rawJson);
        setSelectedSignalReport(null);
        setSimulateSignalDemo(false);
        setActiveTab('inspector');
        setInspectBusy(true);
        if (e.lngLat) {
          setIncForm((f) => ({
            ...f,
            roadName: parsedRoad.highwayName || '',
            latitude: Number(e.lngLat.lat.toFixed(5)),
            longitude: Number(e.lngLat.lng.toFixed(5))
          }));
        }
        try {
          const res = await chennaiApi.inspectRoad({
            road: parsedRoad,
            osmFeatures: dataRef.current?.layers || {},
            travelDirection: 'BOTH',
            forceRefresh: true
          });
          setSelectedRoadReport(res);
          // Promote clicked road on the map if live on-demand flow speed succeeded
          if (res.liveTraffic?.available) {
            setCityData((prev) => {
              if (!prev?.layers?.roads) return prev;
              return {
                ...prev,
                layers: {
                  ...prev.layers,
                  roads: prev.layers.roads.map((r) =>
                    r.roadKey === parsedRoad.roadKey ? { ...r, trafficFlow: res.liveTraffic } : r
                  )
                }
              };
            });
          }
        } catch (err) {
          setError(err.message);
        } finally {
          setInspectBusy(false);
        }
      };

      map.on('click', 'ch-roads-line', handleRoadClick);
      map.on('click', 'ch-roads-unmonitored-line', handleRoadClick);

      mapRef.current = map;
      setMapReady(true);
    });

    return () => {
      if (gpsWatchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Dedicated effect for server-proxied TomTom Traffic Flow Tiles (avoids reloading tiles on road click / incident filter)
  const trafficTilesEnabled = Boolean(cityData?.trafficProvider?.trafficTilesEnabled);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const tileLayerId = 'ch-traffic-tiles-layer';
    const tileSourceId = 'ch-traffic-tiles';
    const showTiles = trafficTilesEnabled && layersVisible.flowTiles && colorMode === 'traffic';
    if (map.getLayer(tileLayerId)) map.removeLayer(tileLayerId);
    if (map.getSource(tileSourceId)) map.removeSource(tileSourceId);
    if (showTiles) {
      map.addSource(tileSourceId, {
        type: 'raster',
        tiles: [`${API_BASE}/chennai/traffic-tile/relative0/{z}/{x}/{y}.png?epoch=${flowTileEpoch}`],
        tileSize: 256,
        attribution: '© TomTom Traffic Flow'
      });
      map.addLayer(
        {
          id: tileLayerId,
          type: 'raster',
          source: tileSourceId,
          paint: { 'raster-opacity': 0.85 }
        },
        'ch-roads-unmonitored-line'
      );
    }
  }, [mapReady, trafficTilesEnabled, layersVisible.flowTiles, colorMode, flowTileEpoch]);

  // Push GeoJSON layers to MapLibre when cityData or layer toggles update
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !cityData?.layers) return;

    const { roads = [], trafficSignals = [], incidents = [], schools = [], hospitals = [], speedBreakers = [], roundabouts = [] } = cityData.layers;

    const monitoredFeatures = [];
    const unmonitoredFeatures = [];

    for (const r of roads) {
      const isMonitored = Boolean(r.trafficFlow?.available && r.trafficFlow?.currentSpeedKmh != null);
      let strokeColor = '#64748B';
      if (colorMode === 'traffic' && layersVisible.liveTraffic) {
        strokeColor = isMonitored
          ? CONGESTION_COLORS[r.trafficFlow?.congestionLevel || 'GREEN'] || '#10B981'
          : '#475569';
      } else if (colorMode === 'risk' && layersVisible.safetyRisk) {
        strokeColor = RISK_COLORS[r.decision || 'MONITOR'] || '#64748B';
      } else if (colorMode === 'maxspeed' && layersVisible.speedLimits) {
        strokeColor = r.postedSpeedLimitKmh != null ? '#06B6D4' : '#475569';
      }
      const feat = {
        type: 'Feature',
        properties: {
          roadKey: r.roadKey,
          roadClass: r.roadClassification,
          isMonitored,
          strokeColor,
          rawJson: JSON.stringify(r)
        },
        geometry: r.geometry
      };
      if (colorMode === 'traffic' && !isMonitored) {
        unmonitoredFeatures.push(feat);
      } else {
        monitoredFeatures.push(feat);
      }
    }

    map.getSource('ch-roads-unmonitored')?.setData({ type: 'FeatureCollection', features: unmonitoredFeatures });
    map.getSource('ch-roads')?.setData({ type: 'FeatureCollection', features: monitoredFeatures });

    const signalFeatures = layersVisible.trafficSignals
      ? trafficSignals.map((s) => ({
          type: 'Feature',
          properties: { rawJson: JSON.stringify(s) },
          geometry: { type: 'Point', coordinates: s.coordinates }
        }))
      : [];
    map.getSource('ch-signals')?.setData({ type: 'FeatureCollection', features: signalFeatures });

    const poiFeatures = [];
    if (layersVisible.schoolsHospitals) {
      for (const sc of schools) {
        poiFeatures.push({
          type: 'Feature',
          properties: { poiColor: '#A855F7', kind: 'school' },
          geometry: { type: 'Point', coordinates: sc.coordinates }
        });
      }
      for (const h of hospitals) {
        poiFeatures.push({
          type: 'Feature',
          properties: { poiColor: '#F43F5E', kind: 'hospital' },
          geometry: { type: 'Point', coordinates: h.coordinates }
        });
      }
    }
    if (layersVisible.calmingAndRoundabouts) {
      for (const sb of speedBreakers) {
        poiFeatures.push({
          type: 'Feature',
          properties: { poiColor: '#FACC15', kind: 'speed_breaker' },
          geometry: { type: 'Point', coordinates: sb.coordinates }
        });
      }
      for (const rb of roundabouts) {
        poiFeatures.push({
          type: 'Feature',
          properties: { poiColor: '#FB923C', kind: 'roundabout' },
          geometry: { type: 'Point', coordinates: rb.coordinates }
        });
      }
    }
    map.getSource('ch-pois')?.setData({ type: 'FeatureCollection', features: poiFeatures });

    const matchesIncidentFilter = (inc) => {
      if (incidentFilter === 'ALL') return true;
      if (incidentFilter === 'OTHER') {
        return ['BROKEN_DOWN_VEHICLE', 'ROAD_OBSTRUCTION', 'OTHER_HAZARD'].includes(inc.incidentType);
      }
      return inc.incidentType === incidentFilter;
    };

    const incFeatures = layersVisible.incidents
      ? incidents
          .filter((i) => i.location?.coordinates && matchesIncidentFilter(i))
          .map((i) => ({
            type: 'Feature',
            properties: {
              incColor:
                i.verificationStatus === 'PROVIDER_REPORTED'
                  ? '#EF4444'
                  : i.verificationStatus === 'VERIFIED_INCIDENT'
                    ? '#F97316'
                    : '#FBBF24'
            },
            geometry: { type: 'Point', coordinates: i.location.coordinates }
          }))
      : [];
    map.getSource('ch-incidents')?.setData({ type: 'FeatureCollection', features: incFeatures });
  }, [cityData, mapReady, colorMode, layersVisible, incidentFilter]);

  // Toggle GPS vehicle dot directly on Chennai map
  const toggleGpsLayer = () => {
    const next = !layersVisible.gpsLocation;
    setLayersVisible((p) => ({ ...p, gpsLocation: next }));
    setGpsError(null);

    if (!next) {
      if (gpsWatchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      mapRef.current?.getSource('ch-gps')?.setData({ type: 'FeatureCollection', features: [] });
      setGpsCoord(null);
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Browser Geolocation API is not available on this device.');
      return;
    }

    gpsWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const c = [pos.coords.longitude, pos.coords.latitude];
        setGpsCoord({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) });
        mapRef.current?.getSource('ch-gps')?.setData({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} }]
        });
      },
      (err) => setGpsError(`GPS Unavailable: ${err.message}`),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  };

  const handleIncidentSubmit = async (e) => {
    e.preventDefault();
    setSubmittingInc(true);
    setIncMsg(null);
    try {
      await chennaiApi.submitIncident({
        ...incForm,
        latitude: Number(incForm.latitude),
        longitude: Number(incForm.longitude)
      });
      setIncMsg('Reported cleanly as UNVERIFIED_USER_REPORT.');
      setIncForm((f) => ({ ...f, title: '', description: '' }));
      await loadViewport({ hubId: activeHubId });
    } catch (err) {
      setIncMsg(`Failed: ${err.response?.data?.error || err.message}`);
    } finally {
      setSubmittingInc(false);
    }
  };

  const stats = cityData?.statistics || {};
  const provider = cityData?.trafficProvider || {};

  return (
    <div className="space-y-4">
      {/* Header & Pilot Hub Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Activity className="w-5 h-5 text-amber-400" />
              <h1 className="text-lg font-bold text-slate-50">
                Chennai City Real-Time Road &amp; Safety Intelligence Pilot
              </h1>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40">
                {cityData?.osmProvenance?.provenanceMode || 'OSM CHENNAI'}
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  provider.configured
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Traffic Feed:{' '}
                {!cityData && loading
                  ? 'LOADING...'
                  : provider.configured
                    ? provider.selectedProvider
                    : 'API KEY NOT CONFIGURED'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Viewport-scoped OpenStreetMap network, traffic signals, incident feeds &amp; Safe System benchmarks across Chennai, Tamil Nadu.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefreshEnabled}
                onChange={(e) => setAutoRefreshEnabled(e.target.checked)}
              />
              <span>Auto-Refresh {autoRefreshEnabled ? `(${secondsToRefresh}s)` : 'Off'}</span>
            </label>
            <button
              type="button"
              onClick={() => loadViewport({ hubId: activeHubId, refresh: true, recordSamples: provider.configured })}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Chennai Tile</span>
            </button>
            <button
              type="button"
              onClick={toggleGpsLayer}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                layersVisible.gpsLocation
                  ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{layersVisible.gpsLocation ? 'GPS On Map' : 'Show My GPS'}</span>
            </button>
          </div>
        </div>

        {/* 8 Quick Demonstration Hub Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {(cityData?.hubs || DEFAULT_CHENNAI_HUBS).map((hub) => (
            <button
              key={hub.id}
              type="button"
              onClick={() => {
                setActiveHubId(hub.id);
                loadViewport({ hubId: hub.id });
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
                activeHubId === hub.id
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
              title={hub.subtitle}
            >
              <MapPin className="w-3 h-3 text-amber-400" />
              <span>{hub.name}</span>
              {hub.isPriorityCorridor && (
                <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  HERO
                </span>
              )}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}
        {gpsError && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            {gpsError}
          </div>
        )}
        {gpsCoord && (
          <div className="text-[11px] text-sky-300 font-mono">
            Live GPS Fix: {gpsCoord.lat.toFixed(5)}, {gpsCoord.lng.toFixed(5)} (±{gpsCoord.accuracy} m)
          </div>
        )}
      </div>

      {/* Live Calculated City Statistics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
        <MetricPill label="Mapped Roads" value={stats.mappedRoads ?? '—'} />
        <MetricPill label="Traffic Signals" value={stats.mappedTrafficSignals ?? '—'} accent="text-cyan-300" />
        <MetricPill label="Flow Monitored" value={stats.monitoredTrafficSegments ?? 0} />
        <MetricPill label="Congested" value={stats.congestedSegments ?? 0} accent="text-orange-300" />
        <MetricPill label="Active Incidents" value={stats.activeReportedIncidents ?? 0} accent="text-red-300" />
        <MetricPill label="Road Closures" value={stats.reportedRoadClosures ?? 0} accent="text-rose-300" />
        <MetricPill
          label="Avg Traffic Spd"
          value={stats.averageObservedTrafficSpeedKmh != null ? `${stats.averageObservedTrafficSpeedKmh} km/h` : 'UNAVAILABLE'}
          accent="text-emerald-300"
        />
        <MetricPill label="Review Flagged" value={stats.segmentsRequiringSafetyReview ?? '—'} accent="text-amber-300" />
        <MetricPill label="Traffic Coverage" value={`${stats.trafficDataCoveragePct ?? 0}%`} />
        <MetricPill
          label="Last Refresh"
          value={stats.lastDataRefreshTime ? new Date(stats.lastDataRefreshTime).toLocaleTimeString() : '—'}
        />
      </div>

      {/* Main Split: Map + Inspector/Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Map Column */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-2.5">
          {/* Layer Mode & Legend */}
          <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-400">Road Coloring:</span>
              {[
                { id: 'traffic', label: 'Live Traffic' },
                { id: 'risk', label: 'Safety Risk' },
                { id: 'maxspeed', label: 'Posted Limits' }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setColorMode(m.id)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    colorMode === m.id ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-300 border border-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] flex-wrap">
              <LegendDot color="#10B981" text="Free-flow" />
              <LegendDot color="#F59E0B" text="Moderate" />
              <LegendDot color="#F97316" text="Heavy" />
              <LegendDot color="#EF4444" text="Severe / Incident" />
              <span className="inline-flex items-center gap-1 text-slate-400">
                <span className="w-4 border-t-2 border-dashed border-slate-500 inline-block" />
                <span>Unprobed Vector (Click for Flow)</span>
              </span>
              <LegendDot color="#22D3EE" text="OSM Signal" />
            </div>
          </div>

          <div className="relative rounded-xl border border-slate-800 overflow-hidden bg-slate-950 h-[470px] sm:h-[580px]">
            <div ref={mapContainerRef} className="w-full h-full" />
            <div className="absolute bottom-2 left-2 rounded-lg bg-[#0b1220]/90 border border-slate-700/80 px-2.5 py-1.5 text-[11px] text-slate-300 flex flex-wrap gap-2">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layersVisible.flowTiles}
                  onChange={(e) => setLayersVisible((p) => ({ ...p, flowTiles: e.target.checked }))}
                />
                <span>City Flow Tiles</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layersVisible.trafficSignals}
                  onChange={(e) => setLayersVisible((p) => ({ ...p, trafficSignals: e.target.checked }))}
                />
                <span>Signals</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layersVisible.incidents}
                  onChange={(e) => setLayersVisible((p) => ({ ...p, incidents: e.target.checked }))}
                />
                <span>Incidents</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layersVisible.schoolsHospitals}
                  onChange={(e) => setLayersVisible((p) => ({ ...p, schoolsHospitals: e.target.checked }))}
                />
                <span>Schools/Hospitals</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layersVisible.calmingAndRoundabouts}
                  onChange={(e) => setLayersVisible((p) => ({ ...p, calmingAndRoundabouts: e.target.checked }))}
                />
                <span>Speed Breakers/Roundabouts</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right Side Panel */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-xl border border-slate-800 bg-[#0f172a] p-4 space-y-3 max-h-[640px] overflow-y-auto">
          <div className="flex gap-1 border-b border-slate-800 pb-2">
            {[
              { id: 'inspector', label: 'Road & Signal Inspector' },
              { id: 'incidents', label: `Incidents (${stats.activeReportedIncidents ?? 0})` },
              { id: 'provider', label: 'API & Validation' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === t.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: CLICK ANY ROAD OR TRAFFIC SIGNAL INSPECTOR */}
          {activeTab === 'inspector' && (
            <div className="space-y-3 text-xs">
              {inspectBusy && (
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-cyan-300">
                  Running SpeedTwin assessment &amp; traffic flow lookup...
                </div>
              )}

              {!inspectBusy && !selectedRoadReport && !selectedSignalReport && (
                <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-4 space-y-2 text-slate-300">
                  <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-amber-400" />
                    <span>Click Any Mapped Road or Cyan Signal Dot</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Click any line segment on the Chennai map to inspect road classification, live traffic flow speed, recorded legal limit (or UNKNOWN), predicted operating speed, Safe-Speed Benchmark, nearby schools, signals, and incidents. Click any cyan signal circle for intersection &amp; signal feed details.
                  </p>
                </div>
              )}

              {/* Signal Inspection View */}
              {selectedSignalReport && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/20 p-3 space-y-1">
                    <div className="text-[10px] uppercase tracking-wide text-cyan-300 font-semibold">
                      Mapped Chennai Traffic Signal ({selectedSignalReport.osmId})
                    </div>
                    <div className="text-sm font-bold text-slate-100">
                      {selectedSignalReport.junctionName}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Associated Road: <strong>{selectedSignalReport.associatedRoadName}</strong>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      [{selectedSignalReport.coordinates[1].toFixed(5)}, {selectedSignalReport.coordinates[0].toFixed(5)}]
                    </div>
                  </div>

                  {/* Honest Signal Status Banner */}
                  <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-300">
                        {selectedSignalReport.signalTiming?.status || 'LIVE_SIGNAL_STATUS_UNAVAILABLE'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {selectedSignalReport.signalTiming?.message}
                    </p>
                    <label className="pt-1 flex items-center gap-2 text-[11px] text-purple-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simulateSignalDemo}
                        onChange={(e) => setSimulateSignalDemo(e.target.checked)}
                      />
                      <span>Enable Simulated Signal Phase Demo (Isolated, Not Real GCTP)</span>
                    </label>
                    {simulateSignalDemo && selectedSignalReport.simulatedDemoPhase && (
                      <div className="mt-2 rounded border border-purple-500/50 bg-purple-950/40 p-2 text-[11px] space-y-1">
                        <div className="text-[10px] font-bold text-purple-200">
                          {selectedSignalReport.simulatedDemoPhase.banner}
                        </div>
                        <div className="flex items-center justify-between font-mono">
                          <span>Demo Phase: {selectedSignalReport.simulatedDemoPhase.phase}</span>
                          <span>{selectedSignalReport.simulatedDemoPhase.remainingPhaseSec}s remaining</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <InfoBox
                      label="Approach Traffic Speed"
                      value={
                        selectedSignalReport.approachSpeedKmh != null
                          ? `${selectedSignalReport.approachSpeedKmh} km/h`
                          : 'UNAVAILABLE'
                      }
                      sub={selectedSignalReport.trafficConditions?.congestionLabel || 'No feed'}
                    />
                    <InfoBox
                      label="Safe-Speed Benchmark"
                      value={`${selectedSignalReport.safeSpeedBenchmarkKmh} km/h`}
                      sub="Preliminary Safe System"
                    />
                    <InfoBox
                      label="Pedestrian Crossings"
                      value={`${selectedSignalReport.nearbyPedestrianCrossingsCount} nearby`}
                      sub="Within 90 m of signal"
                    />
                    <InfoBox
                      label="Nearby Intersecting Rds"
                      value={selectedSignalReport.nearbyRoadNames?.length || 0}
                      sub={selectedSignalReport.nearbyRoadNames?.join(', ') || 'None'}
                    />
                  </div>
                </div>
              )}

              {/* Road Inspection View */}
              {selectedRoadReport && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-100">
                        {selectedRoadReport.assessment?.highwayName || 'Unnamed Road'}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-cyan-300 uppercase">
                        {selectedRoadReport.assessment?.roadClassification}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Length: {selectedRoadReport.assessment?.lengthMetres ?? '—'} m · Confidence:{' '}
                      <strong>{selectedRoadReport.dataConfidence}</strong> ({selectedRoadReport.evidenceCompletenessPct ?? 0}%)
                    </div>
                    <div className="text-[10px] font-mono text-cyan-300">
                      Coverage: {selectedRoadReport.coverageStatus} ·{' '}
                      {selectedRoadReport.liveTraffic?.lastUpdated
                        ? `Refreshed ${new Date(selectedRoadReport.liveTraffic.lastUpdated).toLocaleTimeString()}`
                        : 'No Flow Feed'}
                    </div>
                  </div>

                  {/* Three+Speed Comparison */}
                  <div className="grid grid-cols-2 gap-2">
                    <InfoBox
                      label="Current Traffic Speed"
                      value={
                        selectedRoadReport.liveTraffic?.available
                          ? `${selectedRoadReport.liveTraffic.currentSpeedKmh} km/h`
                          : 'UNAVAILABLE'
                      }
                      sub={selectedRoadReport.liveTraffic?.congestionLabel}
                    />
                    <InfoBox
                      label="Free-Flow Speed"
                      value={
                        selectedRoadReport.liveTraffic?.freeFlowSpeedKmh != null
                          ? `${selectedRoadReport.liveTraffic.freeFlowSpeedKmh} km/h`
                          : 'UNAVAILABLE'
                      }
                      sub={selectedRoadReport.liveTraffic?.provider || 'Provider not configured'}
                    />
                    <InfoBox
                      label="Recorded Legal Limit"
                      value={
                        selectedRoadReport.assessment?.postedSpeedLimit?.maxspeedKmh != null
                          ? `${selectedRoadReport.assessment.postedSpeedLimit.maxspeedKmh} km/h`
                          : 'UNKNOWN'
                      }
                      sub={selectedRoadReport.assessment?.postedSpeedLimit?.status || 'UNKNOWN_LIMIT'}
                    />
                    <InfoBox
                      label="Predicted Operating Spd"
                      value={
                        selectedRoadReport.assessment?.speedEstimate?.centralEstimateKmh != null
                          ? `${selectedRoadReport.assessment.speedEstimate.centralEstimateKmh} km/h`
                          : 'INSUFFICIENT'
                      }
                      sub={selectedRoadReport.assessment?.speedEstimate?.mode || 'Observed speed missing'}
                    />
                    <InfoBox
                      label="Safe-Speed Benchmark"
                      value={`${selectedRoadReport.assessment?.benchmark?.candidateBenchmarkKmh ?? '—'} km/h`}
                      sub="Preliminary Safe System"
                    />
                    <InfoBox
                      label="Safety Risk Decision"
                      value={selectedRoadReport.assessment?.quickSummary?.decisionClass || 'VERIFY_FIRST'}
                      sub={`VRU Risk: ${selectedRoadReport.assessment?.quickSummary?.vruRisk ?? '—'}`}
                    />
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1 text-[11px]">
                    <div className="font-semibold text-slate-200">Mapped Context Along This Road</div>
                    <div className="text-slate-400">
                      Signals: <strong>{selectedRoadReport.nearbySignals?.length || 0}</strong> · Schools:{' '}
                      <strong>{selectedRoadReport.nearbySchools?.length || 0}</strong> · Hospitals:{' '}
                      <strong>{selectedRoadReport.nearbyHospitals?.length || 0}</strong> · Speed Breakers:{' '}
                      <strong>{selectedRoadReport.nearbySpeedBreakers?.length || 0}</strong> · Reported Incidents:{' '}
                      <strong>{selectedRoadReport.nearbyIncidents?.length || 0}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: INCIDENTS & VOLUNTARY CROWDSOURCING */}
          {activeTab === 'incidents' && (
            <div className="space-y-3 text-xs">
              <form onSubmit={handleIncidentSubmit} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Siren className="w-4 h-4 text-amber-400" />
                  <span>Report Road Incident (Voluntary Crowdsource)</span>
                </div>
                <p className="text-[10px] text-slate-400">
                  Saved strictly as <span className="text-amber-300 font-semibold">UNVERIFIED_USER_REPORT</span> (distinct from TomTom provider reports and verified authority incidents). Click map first to auto-fill coordinates.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={incForm.incidentType}
                    onChange={(e) => setIncForm((f) => ({ ...f, incidentType: e.target.value }))}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
                  >
                    <option value="ROAD_OBSTRUCTION">Road Obstruction</option>
                    <option value="ROADWORKS">Roadworks</option>
                    <option value="BROKEN_DOWN_VEHICLE">Broken-Down Vehicle</option>
                    <option value="ROAD_CLOSURE">Road Closure</option>
                    <option value="ACCIDENT">Accident</option>
                    <option value="OTHER_HAZARD">Other Hazard</option>
                  </select>
                  <select
                    value={incForm.severity}
                    onChange={(e) => setIncForm((f) => ({ ...f, severity: e.target.value }))}
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
                  >
                    <option value="LOW">Low Severity</option>
                    <option value="MODERATE">Moderate Severity</option>
                    <option value="MAJOR">Major Severity</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  minLength={4}
                  placeholder="Short hazard description (e.g., Waterlogging near signal)"
                  value={incForm.title}
                  onChange={(e) => setIncForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-400">
                  <div>Lat: {incForm.latitude}</div>
                  <div>Lng: {incForm.longitude}</div>
                </div>
                <button
                  type="submit"
                  disabled={submittingInc}
                  className="w-full py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs"
                >
                  {submittingInc ? 'Submitting...' : 'Submit Unverified Hazard Report'}
                </button>
                {incMsg && <div className="text-[11px] text-cyan-300">{incMsg}</div>}
              </form>

              <div className="space-y-2">
                {/* Incident Category Filters */}
                <div className="flex flex-wrap gap-1">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'ACCIDENT', label: 'Accidents' },
                    { id: 'SEVERE_CONGESTION', label: 'Congestion' },
                    { id: 'ROAD_CLOSURE', label: 'Closures' },
                    { id: 'ROADWORKS', label: 'Roadworks' },
                    { id: 'OTHER', label: 'Obstructions' }
                  ].map((f) => {
                    const count = (cityData?.layers?.incidents || []).filter((i) =>
                      f.id === 'ALL'
                        ? true
                        : f.id === 'OTHER'
                          ? ['BROKEN_DOWN_VEHICLE', 'ROAD_OBSTRUCTION', 'OTHER_HAZARD'].includes(i.incidentType)
                          : i.incidentType === f.id
                    ).length;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setIncidentFilter(f.id)}
                        className={`px-2 py-1 rounded text-[10px] font-semibold border transition ${
                          incidentFilter === f.id
                            ? 'bg-red-500/20 border-red-400 text-red-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f.label} ({count})
                      </button>
                    );
                  })}
                </div>

                {(cityData?.layers?.incidents || []).filter((i) =>
                  incidentFilter === 'ALL'
                    ? true
                    : incidentFilter === 'OTHER'
                      ? ['BROKEN_DOWN_VEHICLE', 'ROAD_OBSTRUCTION', 'OTHER_HAZARD'].includes(i.incidentType)
                      : i.incidentType === incidentFilter
                ).length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-[11px] text-slate-400">
                    No active provider or crowdsourced incidents match this filter in the current Chennai viewport.
                  </div>
                ) : (
                  (cityData?.layers?.incidents || [])
                    .filter((i) =>
                      incidentFilter === 'ALL'
                        ? true
                        : incidentFilter === 'OTHER'
                          ? ['BROKEN_DOWN_VEHICLE', 'ROAD_OBSTRUCTION', 'OTHER_HAZARD'].includes(i.incidentType)
                          : i.incidentType === incidentFilter
                    )
                    .map((inc) => (
                    <div key={inc.incidentKey} className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-100">{inc.title}</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                          {inc.verificationStatus}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Type: {inc.incidentType} · Source: {inc.sourceType} · Severity: {inc.severity}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: TRAFFIC PROVIDER SETUP & SPEED PREDICTION VALIDATION */}
          {activeTab === 'provider' && (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-3 space-y-1.5">
                <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  <span>Real-Time Traffic Provider Status</span>
                </div>
                <div className="text-[11px] text-slate-300">
                  Selected Provider: <strong>{provider.selectedProvider || 'NONE_CONFIGURED'}</strong>
                </div>
                <p className="text-[11px] text-slate-400">{provider.freeTierNote}</p>
                {provider.setupInstructions && (
                  <div className="mt-2 rounded border border-amber-500/40 bg-amber-950/20 p-2.5 space-y-1 text-[11px] text-amber-100">
                    <div className="font-semibold text-amber-300">How to Enable Live TomTom Traffic (Free Tier)</div>
                    <ol className="list-decimal pl-4 space-y-1 text-[10px]">
                      {provider.setupInstructions.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900 p-3 space-y-2">
                <div className="font-semibold text-slate-100">
                  Speed Prediction Validation (Held-Out Traffic Observations)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <InfoBox
                    label="Validation Status"
                    value={speedValidation?.status || 'NOT_EVALUATED'}
                    sub={`Min required: ${speedValidation?.minimumRequired ?? 10} samples`}
                  />
                  <InfoBox
                    label="Held-Out Paired Count"
                    value={speedValidation?.heldOutPairedCount ?? 0}
                    sub={`Total logged: ${speedValidation?.totalProviderObservations ?? 0}`}
                  />
                  <InfoBox
                    label="Prediction MAE"
                    value={speedValidation?.maeKmh != null ? `${speedValidation.maeKmh} km/h` : 'NOT_EVALUATED'}
                    sub="Predicted vs Provider Speed"
                  />
                  <InfoBox
                    label="Prediction RMSE"
                    value={speedValidation?.rmseKmh != null ? `${speedValidation.rmseKmh} km/h` : 'NOT_EVALUATED'}
                    sub="Zero fabricated metrics"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricPill({ label, value, accent = 'text-slate-100' }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-[#0f172a] px-2.5 py-2">
      <div className="text-[10px] text-slate-400 truncate">{label}</div>
      <div className={`text-xs font-bold font-mono mt-0.5 truncate ${accent}`}>{value}</div>
    </div>
  );
}

function InfoBox({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="text-xs font-bold text-slate-100 mt-0.5">{value}</div>
      {sub && <div className="text-[10px] text-slate-500 mt-0.5 truncate" title={sub}>{sub}</div>}
    </div>
  );
}

function LegendDot({ color, text }) {
  return (
    <span className="inline-flex items-center gap-1 text-slate-300">
      <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: color }} />
      <span>{text}</span>
    </span>
  );
}
