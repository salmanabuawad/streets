import { useState, useEffect, useCallback, useRef } from 'react';
import { Square, MousePointer, X } from 'lucide-react';
import type { Map as LeafletMap, LatLngBounds, Rectangle as LeafletRectangle } from 'leaflet';
import L from 'leaflet';

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */

interface MapToolsProps {
  map: React.RefObject<LeafletMap | null>;
  onRectangleSelect: (bounds: LatLngBounds) => void;
}

type ToolMode = 'pointer' | 'rectangle';

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function MapTools({ map, onRectangleSelect }: MapToolsProps) {
  const [mode, setMode] = useState<ToolMode>('pointer');
  const [drawing, setDrawing] = useState(false);
  const [selectedBounds, setSelectedBounds] = useState<LatLngBounds | null>(null);
  const [featureCount, setFeatureCount] = useState<number | null>(null);

  const startLatLngRef = useRef<L.LatLng | null>(null);
  const rectangleRef = useRef<LeafletRectangle | null>(null);

  // Clean up rectangle overlay
  const clearRectangle = useCallback(() => {
    if (rectangleRef.current) {
      rectangleRef.current.remove();
      rectangleRef.current = null;
    }
  }, []);

  // Reset state
  const resetSelection = useCallback(() => {
    clearRectangle();
    setSelectedBounds(null);
    setFeatureCount(null);
    setDrawing(false);
    startLatLngRef.current = null;
  }, [clearRectangle]);

  // Switch to pointer mode
  function handlePointerMode() {
    setMode('pointer');
    resetSelection();
    const m = map.current;
    if (m) {
      m.dragging.enable();
      m.getContainer().style.cursor = '';
    }
  }

  // Switch to rectangle selection mode
  function handleRectangleMode() {
    setMode('rectangle');
    resetSelection();
    const m = map.current;
    if (m) {
      m.dragging.disable();
      m.getContainer().style.cursor = 'crosshair';
    }
  }

  // Count GeoJSON features within bounds
  const countFeaturesInBounds = useCallback((bounds: LatLngBounds): number => {
    const m = map.current;
    if (!m) return 0;
    let count = 0;
    m.eachLayer((layer: any) => {
      if (layer.feature && layer.getBounds) {
        try {
          if (bounds.intersects(layer.getBounds())) count++;
        } catch {
          // Some layers may not have proper bounds
        }
      } else if (layer.feature && layer.getLatLng) {
        try {
          if (bounds.contains(layer.getLatLng())) count++;
        } catch {
          // Ignore
        }
      }
    });
    return count;
  }, [map]);

  // Mouse event handlers for rectangle drawing
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    function onMouseDown(e: L.LeafletMouseEvent) {
      if (mode !== 'rectangle') return;
      startLatLngRef.current = e.latlng;
      setDrawing(true);
      clearRectangle();
    }

    function onMouseMove(e: L.LeafletMouseEvent) {
      if (mode !== 'rectangle' || !startLatLngRef.current) return;
      const bounds = L.latLngBounds(startLatLngRef.current, e.latlng);

      if (rectangleRef.current) {
        rectangleRef.current.setBounds(bounds);
      } else {
        rectangleRef.current = L.rectangle(bounds, {
          color: '#2563eb',
          weight: 2,
          fillOpacity: 0.1,
          dashArray: '6 3',
        }).addTo(m as L.Map);
      }
    }

    function onMouseUp(e: L.LeafletMouseEvent) {
      if (mode !== 'rectangle' || !startLatLngRef.current) return;
      const bounds = L.latLngBounds(startLatLngRef.current, e.latlng);
      setDrawing(false);
      startLatLngRef.current = null;

      // Finalize the rectangle style
      if (rectangleRef.current) {
        rectangleRef.current.setStyle({
          color: '#2563eb',
          weight: 2,
          fillOpacity: 0.15,
          dashArray: '',
        });
      }

      setSelectedBounds(bounds);
      const count = countFeaturesInBounds(bounds);
      setFeatureCount(count);
      onRectangleSelect(bounds);
    }

    m.on('mousedown', onMouseDown);
    m.on('mousemove', onMouseMove);
    m.on('mouseup', onMouseUp);

    return () => {
      m.off('mousedown', onMouseDown);
      m.off('mousemove', onMouseMove);
      m.off('mouseup', onMouseUp);
    };
  }, [map, mode, clearRectangle, countFeaturesInBounds, onRectangleSelect]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearRectangle();
      const m = map.current;
      if (m) {
        m.dragging.enable();
        m.getContainer().style.cursor = '';
      }
    };
  }, [map, clearRectangle]);

  function formatCoord(val: number): string {
    return val.toFixed(5);
  }

  return (
    <div className="absolute top-3 left-3 z-[1000] flex flex-col gap-2">
      {/* Tool buttons */}
      <div className="bg-white/95 backdrop-blur-sm rounded-lg border border-theme-card-border shadow-lg overflow-hidden">
        <div className="flex">
          <button
            onClick={handlePointerMode}
            className={`p-2.5 transition-colors ${
              mode === 'pointer'
                ? 'bg-blue-600 text-white'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
            title="Pointer (pan/zoom)"
          >
            <MousePointer className="w-4 h-4" />
          </button>
          <div className="w-px bg-gray-200" />
          <button
            onClick={handleRectangleMode}
            className={`p-2.5 transition-colors ${
              mode === 'rectangle'
                ? 'bg-blue-600 text-white'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
            title="Select area"
          >
            <Square className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Drawing indicator */}
      {drawing && (
        <div className="bg-blue-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg shadow-lg">
          Drawing... release to finish
        </div>
      )}

      {/* Selected bounds info */}
      {selectedBounds && !drawing && (
        <div className="bg-white/95 backdrop-blur-sm rounded-lg border border-theme-card-border shadow-lg p-3 max-w-[220px]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-theme-text-primary">Selection</span>
            <button
              onClick={() => {
                resetSelection();
                if (mode === 'rectangle') {
                  const m = map.current;
                  if (m) m.getContainer().style.cursor = 'crosshair';
                }
              }}
              className="p-0.5 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {featureCount !== null && (
            <div className="mb-2 text-sm">
              <span className="font-semibold text-blue-600">{featureCount}</span>
              <span className="text-theme-text-muted ml-1">feature{featureCount !== 1 ? 's' : ''} found</span>
            </div>
          )}

          <div className="space-y-0.5 text-xs text-theme-text-muted">
            <div>
              NW: {formatCoord(selectedBounds.getNorth())}, {formatCoord(selectedBounds.getWest())}
            </div>
            <div>
              SE: {formatCoord(selectedBounds.getSouth())}, {formatCoord(selectedBounds.getEast())}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
