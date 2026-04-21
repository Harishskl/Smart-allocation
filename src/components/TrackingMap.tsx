import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { FoodListing } from '../types';
import { MapPin, Navigation, Package, Clock, AlertCircle } from 'lucide-react';
import { cn } from './Shared';

// Custom icons
const volunteerIcon = L.divIcon({
  className: 'custom-div-icon',
  html: `<div class="bg-blue-600 p-2 rounded-full border-2 border-white shadow-lg animate-pulse">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 16c0-1.1.9-2 2-2s2 .9 2 2c0 1.1-.9 2-2 2s-2-.9-2-2zM6 16c0-1.1.9-2 2-2s2 .9 2 2c0 1.1-.9 2-2 2s-2-.9-2-2zM4 14l2-8h12l2 8"/><path d="M6 10h12v4H6z"/></svg>
        </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const ngoIcon = L.divIcon({
  className: 'custom-div-icon',
  html: `<div class="bg-emerald-600 p-2 rounded-full border-2 border-white shadow-lg">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M3 7v1a3 3 0 0 0 6 0V7m0 1a3 3 0 0 0 6 0V7m0 1a3 3 0 0 0 6 0V7"/><path d="M4 21V4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v17"/></svg>
        </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

interface TrackingMapProps {
  listing: FoodListing;
  volunteerLocation?: { lat: number; lng: number };
  destinationLocation?: { lat: number; lng: number }; // Optional NGO destination
}

function ChangeView({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, 15);
  }, [center, map]);
  return null;
}

const TrackingMap: React.FC<TrackingMapProps> = ({ listing, volunteerLocation, destinationLocation }) => {
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (!listing.lastUpdated) return;
    const lastUpdate = new Date(listing.lastUpdated).getTime();
    const now = Date.now();
    // If not updated for 30 seconds, consider tracking paused/disconnected
    setIsPaused(now - lastUpdate > 30000);
    
    const interval = setInterval(() => {
      const now = Date.now();
      setIsPaused(now - lastUpdate > 30000);
    }, 10000);

    return () => clearInterval(interval);
  }, [listing.lastUpdated]);

  const volPos = volunteerLocation || listing.currentLocation;
  const pickupPos = listing.location;
  const ngoPos = destinationLocation || listing.location; // Fallback to pickup if no NGO yet

  const center: [number, number] = volPos ? [volPos.lat, volPos.lng] : [pickupPos.lat, pickupPos.lng];

  // Animation styles for the route
  const pathOptions = { color: '#e2e8f0', weight: 6, opacity: 0.5 }; // Background path
  const progressOptions = { color: '#2563eb', weight: 6, opacity: 0.8 }; // Traveled path
  const remainingOptions = { color: '#3b82f6', weight: 4, opacity: 1, dashArray: '10, 15', dashSpeed: '-10' }; // Remaining path

  return (
    <div className="relative h-full w-full rounded-2xl overflow-hidden shadow-inner border border-gray-100">
      <style>{`
        @keyframes dash-flow {
          to {
            stroke-dashoffset: -100;
          }
        }
        .animate-route-flow {
          animation: dash-flow 3s linear infinite;
        }
      `}</style>
      <MapContainer 
        center={center} 
        zoom={15} 
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        {/* Pickup Marker */}
        <Marker position={[pickupPos.lat, pickupPos.lng]} icon={L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="bg-purple-600 p-2 rounded-full border-2 border-white shadow-lg">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                </div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        })}>
          <Popup>
            <div className="font-bold">Pickup Point</div>
            <div className="text-xs text-gray-500">{listing.restaurantName}</div>
          </Popup>
        </Marker>

        {/* NGO Marker */}
        <Marker position={[ngoPos.lat, ngoPos.lng]} icon={ngoIcon}>
          <Popup>
            <div className="font-bold">NGO Destination</div>
            <div className="text-xs text-emerald-600">Receiving Point</div>
          </Popup>
        </Marker>

        {/* Volunteer Marker */}
        {volPos && (
          <Marker position={[volPos.lat, volPos.lng]} icon={volunteerIcon}>
            <Popup>
              <div className="font-bold">Volunteer</div>
              <div className="text-xs text-blue-600 font-bold">In Transit</div>
            </Popup>
          </Marker>
        )}

        {/* Full Planned Path (Faint) */}
        {volPos && ngoPos && (
          <Polyline 
            positions={[
              [pickupPos.lat, pickupPos.lng],
              [ngoPos.lat, ngoPos.lng]
            ]} 
            pathOptions={pathOptions}
          />
        )}

        {/* Completed Progress Path */}
        {volPos && pickupPos && (
          <Polyline 
            positions={[
              [pickupPos.lat, pickupPos.lng],
              [volPos.lat, volPos.lng]
            ]} 
            pathOptions={progressOptions}
          />
        )}

        {/* Remaining Animation Path */}
        {volPos && ngoPos && (
          <Polyline 
            positions={[
              [volPos.lat, volPos.lng],
              [ngoPos.lat, ngoPos.lng]
            ]} 
            color="#3b82f6"
            weight={4}
            opacity={1}
            dashArray="10, 15"
            className="animate-route-flow"
          />
        )}
        
        <ChangeView center={center} />
      </MapContainer>

      {/* Overlay status */}
      <div className="absolute top-4 left-4 right-4 flex justify-between items-start pointer-events-none">
        <div className="bg-white/90 backdrop-blur-sm p-3 rounded-2xl shadow-lg border border-gray-100 pointer-events-auto">
          <div className="flex items-center gap-3">
            <div className={cn(
              "w-2 h-2 rounded-full",
              isPaused ? "bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.5)]" : "bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]"
            )} />
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Status</p>
              <p className="text-sm font-bold text-gray-900">
                {isPaused ? 'Tracking Paused' : 'Live Tracking Active'}
              </p>
            </div>
          </div>
        </div>

        {listing.estimatedArrival && (
          <div className="bg-blue-600 p-3 rounded-2xl shadow-lg border border-blue-500 pointer-events-auto text-white">
            <p className="text-[10px] font-black uppercase tracking-widest opacity-70">ETA</p>
            <p className="text-sm font-black">
              {new Date(listing.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        )}
      </div>

      {isPaused && (
        <div className="absolute inset-0 bg-gray-900/10 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
          <div className="bg-white px-4 py-2 rounded-full shadow-xl border border-gray-100 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-orange-500" />
            <span className="text-xs font-bold text-gray-700">Waiting for GPS signal...</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default TrackingMap;
