import { useState, useEffect, useCallback, useRef } from "react";
import io from "socket.io-client";
import {
  MapPin,
  SlidersHorizontal,
  Copy,
  WifiOff,
  ShieldCheck,
  Timer,
  EyeOff,
} from "lucide-react";
import "./App.css";
import Chats from "./Components/Chats";

const socket = io.connect(import.meta.env.VITE_BACKEND_URL);

const FILTERS = [
  "All nearby",
  "Most alive",
  "Chill",
  "Nightlife",
  "Outdoors",
  "Culture",
];
const PAGE_SIZE = 6;
const REFRESH_MS = 30000;

const ANIMALS = [
  "Fox",
  "Owl",
  "Lynx",
  "Heron",
  "Otter",
  "Moth",
  "Wolf",
  "Raven",
  "Panda",
  "Gecko",
];
const makeAlias = () =>
  `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]} · #${Math.floor(1000 + Math.random() * 9000)}`;

/* ---------- small helpers ---------- */
const timeAgo = (ts) => {
  if (!ts) return "just now";
  const mins = Math.floor((Date.now() - ts) / 60000);
  return mins < 1 ? "just now" : `${mins}m ago`;
};

const getMeta = (room) => {
  const online = room.online ?? room.users ?? room.userCount ?? null;
  const distance = typeof room.distance === "number" ? room.distance : null;
  const tags = Array.isArray(room.tags) ? room.tags : [];
  let expires = "Expires in 2h";
  if (room.expiresAt) {
    const mins = Math.max(
      0,
      Math.round((new Date(room.expiresAt) - Date.now()) / 60000),
    );
    expires =
      mins >= 60
        ? `Expires in ${Math.round(mins / 60)}h`
        : `Expires in ${mins}m`;
  }
  return {
    name: room.name || `Room ${String(room.id).slice(0, 6)}`,
    description:
      room.description || "A nearby place to start an anonymous conversation.",
    online,
    distance,
    tags,
    expires,
  };
};

// positions of the floating room labels on the radar
const RADAR_SLOTS = [
  { top: "26%", left: "2%" },
  { top: "42%", left: "70%" },
  { top: "80%", left: "20%" },
  { top: "84%", left: "56%" },
];

function App() {
  const [username, setUsername] = useState(makeAlias);
  const [roomId, setRoomId] = useState("");
  const [showChat, setShowChat] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [userLocation, setUserLocation] = useState(null);

  // UI state
  const [areaName, setAreaName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [, setTick] = useState(0);
  const [socketLive, setSocketLive] = useState(socket.connected);
  const [filter, setFilter] = useState("All nearby");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [joined, setJoined] = useState([]);

  const roomsRef = useRef(null);

  /* ---------- location ---------- */
  const requestLocation = useCallback(() => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (err) => {
        console.log("Location error:", err);
      },
    );
  }, []);

  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  // Friendly area name (optional, falls back silently)
  useEffect(() => {
    if (!userLocation) return;
    fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=14&lat=${userLocation.latitude}&lon=${userLocation.longitude}`,
    )
      .then((r) => r.json())
      .then((d) => {
        const a = d.address || {};
        const area =
          a.suburb || a.neighbourhood || a.city_district || a.town || a.village;
        const city = a.city || a.town || a.state;
        setAreaName(
          [area, city]
            .filter(Boolean)
            .filter((v, i, arr) => arr.indexOf(v) === i)
            .join(", "),
        );
      })
      .catch(() => {});
  }, [userLocation]);

  /* ---------- socket status ---------- */
  useEffect(() => {
    const on = () => setSocketLive(true);
    const off = () => setSocketLive(false);
    socket.on("connect", on);
    socket.on("disconnect", off);
    return () => {
      socket.off("connect", on);
      socket.off("disconnect", off);
    };
  }, []);

  /* ---------- fetch nearby rooms (auto-refresh) ---------- */
  const fetchRooms = useCallback(async () => {
    if (!userLocation) return;
    setLoading(true);
    setError(false);
    try {
      const response = await fetch(
        `${import.meta.env.VITE_BACKEND_URL}/rooms`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(userLocation),
        },
      );
      if (!response.ok) throw new Error("Bad response");
      const data = await response.json();
      setRooms(data);
      setLastUpdated(Date.now());
    } catch (err) {
      console.log("Rooms error:", err);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [userLocation]);

  useEffect(() => {
    fetchRooms();
    const refresh = setInterval(fetchRooms, REFRESH_MS);
    return () => clearInterval(refresh);
  }, [fetchRooms]);

  // re-render every 30s so "updated Xm ago" stays fresh
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  /* ---------- join / create ---------- */
  const joinRoom = (id) => {
    if (!username) {
      alert("Enter your name first");
      return;
    }

    setRoomId(id);
    setJoined((prev) => (prev.includes(id) ? prev : [...prev, id]));

    socket.emit("join_room", {
      roomId: id,
      username: username,
    });

    setShowChat(true);
  };

  const createRoom = async () => {
    if (!username) return alert("Enter your name first");
    if (!userLocation) return alert("Location not ready");

    const response = await fetch(
      `${import.meta.env.VITE_BACKEND_URL}/create-room`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userLocation),
      },
    );

    const data = await response.json();

    setRoomId(data.roomId);
    setJoined((prev) =>
      prev.includes(data.roomId) ? prev : [...prev, data.roomId],
    );

    socket.emit("join_room", {
      roomId: data.roomId,
      username: username,
    });

    setShowChat(true);
  };

  const copyId = (id) => {
    navigator.clipboard?.writeText(String(id)).catch(() => {});
  };

  // hero CTA: (re)ask for location if needed, then jump to rooms
  const findNearby = () => {
    if (!userLocation) requestLocation();
    roomsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---------- derived list: filter, search, sort, paginate ---------- */
  const visible = rooms
    .filter((room) => {
      const m = getMeta(room);
      if (filter !== "All nearby" && filter !== "Most alive") {
        if (!m.tags.some((t) => t.toLowerCase() === filter.toLowerCase()))
          return false;
      }
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const ma = getMeta(a);
      const mb = getMeta(b);
      if (filter === "Most alive") return (mb.online ?? 0) - (ma.online ?? 0);
      return (ma.distance ?? Infinity) - (mb.distance ?? Infinity);
    });

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRooms = visible.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const areaLabel = areaName || "Your current area";

  if (showChat) {
    return (
      <div className="pp">
        <Chats socket={socket} username={username} roomId={roomId} />
      </div>
    );
  }

  return (
    <div className="hl-page">
      {/* ================= HERO ================= */}
      <section className="hl-hero">
        {/* ---- left ---- */}
        <div className="hl-hero-left">
          <div className="hl-hero-top">
            <div className="hl-brand">
              <div className="hl-logo">
                <svg
                  viewBox="0 0 24 24"
                  width="25"
                  height="25"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    d="M4 5.5C4 4.67 4.67 4 5.5 4H15C15.83 4 16.5 4.67 16.5 5.5V12C16.5 12.83 15.83 13.5 15 13.5H9L5 17V13.5H5.5C4.67 13.5 4 12.83 4 12V5.5Z"
                    stroke="#F3EEE3"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M10 17H16L19.5 20V16.5C20.33 16.5 21 15.83 21 15V9.5C21 8.67 20.33 8 19.5 8H18"
                    stroke="#D9541E"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div>
                <h2>halo</h2>
                <span>ANONYMOUS · LOCAL · ALIVE</span>
              </div>
            </div>
            <div className="hl-nologin">No login · No profile</div>
          </div>

          <div className="hl-hero-body">
            <div className="hl-new">
              <span className="hl-new-tag">New</span>
              {userLocation
                ? `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} live within 5 km of you`
                : "Waiting for your location permission..."}
            </div>

            <h1 className="hl-title">
              Find your people.
              <em>Stay anonymous.</em>
            </h1>

            <p className="hl-lead">
              halo drops you into slow, location-based conversations with
              strangers nearby. No names, no followers — just rooms that burn
              away after 2 hours.
            </p>

            <div className="hl-locate">
              <div className="hl-locate-icon">
                <MapPin size={20} />
              </div>
              <div className="hl-locate-text">
                <strong>Share approximate location to find rooms</strong>
                <span>
                  Fuzzy to ~500 m · never your exact pin · off anytime
                </span>
              </div>
              <button className="hl-cta" onClick={findNearby}>
                Find Nearby Rooms
              </button>
            </div>

            <div className="hl-trust">
              <span>
                <ShieldCheck size={15} /> Ghost alias auto-made
              </span>
              <span>
                <Timer size={15} /> Auto-delete in 2h
              </span>
              <span>
                <EyeOff size={15} /> Nothing stored
              </span>
            </div>
          </div>

          <div className="hl-proof">
            <div className="hl-proof-item">
              <span className="hl-proof-av">F</span>
              <p>Lena found her run club</p>
            </div>
            <div className="hl-proof-item">
              <span className="hl-proof-av orange">J</span>
              <p>Jonas talks films nightly</p>
            </div>
            <p className="hl-proof-live">Gespräch Nº 48,210 live</p>
          </div>
        </div>

        {/* ---- right ---- */}
        <div className="hl-hero-right">
          <div className="hl-map-top">
            <span className="hl-map-label">
              <i className="hl-dot" /> Live map · {areaLabel}
            </span>
            <span className="hl-map-radius">Radius 5 km</span>
          </div>

          <div className="hl-radar-wrap">
            <div className="hl-radar">
              <div className="hl-ring r1" />
              <div className="hl-ring r2" />
              <div className="hl-ring r3" />
              <div className="hl-you">
                <strong>YOU</strong>
                <span>fuzzy · 500 m</span>
              </div>

              <i className="hl-orbit o1" />
              <i className="hl-orbit o2" />
              <i className="hl-orbit o3" />

              {rooms.slice(0, RADAR_SLOTS.length).map((room, i) => {
                const m = getMeta(room);
                return (
                  <button
                    key={room.id}
                    className={`hl-float ${joined.includes(room.id) ? "inside" : ""}`}
                    style={RADAR_SLOTS[i]}
                    onClick={() => joinRoom(room.id)}
                    title={`Join ${m.name}`}
                    aria-label={`Join ${m.name}${m.online !== null ? `, ${m.online} online` : ""}`}
                  >
                    <span className="hl-float-name">{m.name}</span>
                    {m.online !== null && (
                      <span className="hl-float-count">{m.online}</span>
                    )}
                    <span className="hl-float-marker" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hl-stats">
            <div>
              <h4>
                5<span>km</span>
              </h4>
              <p>Discovery radius, walkable talk only</p>
            </div>
            <div>
              <h4>
                2<span>h</span>
              </h4>
              <p>Then every word vanishes forever</p>
            </div>
            <div>
              <h4>
                0<span>×</span>
              </h4>
              <p>Names, photos, follows, history</p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= DISCOVER ================= */}
      <section className="hl-discover" ref={roomsRef}>
        <div className="hl-disc-head">
          <div className="hl-disc-left">
            <div className="hl-pills">
              <div className="hl-pill dark">
                <MapPin size={13} /> {areaLabel}
              </div>
              <div className="hl-pill light">
                <i className="hl-dot" /> Radius 5 km
              </div>
              <span className="hl-fuzzy">
                Fuzzy location · updated {timeAgo(lastUpdated)}
              </span>
            </div>
            <h2 className="hl-disc-title">Conversations Around You.</h2>
            <p className="hl-disc-sub">
              {userLocation
                ? `${rooms.length} live ${rooms.length === 1 ? "room" : "rooms"} within walking distance — pick one, you are a ghost until you speak.`
                : "Waiting for your location permission..."}
            </p>
          </div>

          <div className="hl-identity">
            <div className="hl-identity-label">
              <span>YOU APPEAR AS</span>
              <span className="hl-ghost">
                <i className="hl-dot" /> Ghost mode
                {joined.length > 0 && (
                  <span className="hl-badge">{joined.length}</span>
                )}
              </span>
            </div>
            <h3>{username}</h3>
            <p>No name · No photo · No trace</p>
            <button
              className="hl-regen"
              onClick={() => setUsername(makeAlias())}
            >
              Regenerate alias
            </button>
          </div>
        </div>

        <div className="hl-toolbar">
          <input
            className="hl-search"
            type="text"
            placeholder="Search rooms, moods, streets..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <button
            className="hl-sort"
            onClick={() => {
              setFilter(filter === "Most alive" ? "All nearby" : "Most alive");
              setPage(1);
            }}
          >
            <SlidersHorizontal size={14} />{" "}
            {filter === "Most alive" ? "Most alive" : "Nearest"}
          </button>
        </div>

        {/* filters */}
        <div className="hl-filters">
          <div className="hl-chips">
            {FILTERS.map((f) => (
              <button
                key={f}
                className={`hl-chip ${filter === f ? "active" : ""}`}
                onClick={() => {
                  setFilter(f);
                  setPage(1);
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <span className={`hl-live ${socketLive ? "" : "off"}`}>
            <i className="hl-dot green" />
            Auto-refresh · Socket {socketLive ? "live" : "offline"}
          </span>
        </div>

        {/* rooms grid */}
        {!userLocation ? (
          <div className="hl-empty">
            <h3>Finding your location</h3>
            <p>Allow location access to discover conversations around you.</p>
          </div>
        ) : visible.length === 0 && !loading ? (
          <div className="hl-empty">
            <h3>
              {rooms.length === 0
                ? "No conversations nearby"
                : "No rooms match"}
            </h3>
            <p>
              {rooms.length === 0
                ? "There are currently no available rooms in your area. You can start one yourself."
                : "Try a different filter or search term."}
            </p>
          </div>
        ) : (
          <div className="hl-grid">
            {pageRooms.map((room) => {
              const m = getMeta(room);
              const inside = joined.includes(room.id);
              return (
                <article
                  className={`hl-card ${inside ? "inside" : ""}`}
                  key={room.id}
                >
                  <div className="hl-card-top">
                    <div className={`hl-avatar ${inside ? "orange" : ""}`}>
                      {m.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="hl-card-title">
                      <h3>{m.name}</h3>
                      <div className="hl-card-meta">
                        {m.online !== null && (
                          <>
                            <i className="hl-dot" /> {m.online} online
                          </>
                        )}
                        {m.online !== null && m.distance !== null && (
                          <span className="sep">·</span>
                        )}
                        {m.distance !== null && <>{m.distance.toFixed(1)} km</>}
                        {m.online === null && m.distance === null && (
                          <>
                            <i className="hl-dot" /> Open now
                          </>
                        )}
                      </div>
                    </div>
                    {inside && <span className="hl-inside">INSIDE</span>}
                  </div>

                  <p className="hl-card-desc">{m.description}</p>

                  <div className="hl-card-tags">
                    <div className="hl-tags">
                      {m.tags.slice(0, 2).map((t) => (
                        <span className="hl-tag" key={t}>
                          {t}
                        </span>
                      ))}
                    </div>
                    <span className="hl-expires">{m.expires}</span>
                  </div>

                  <div className="hl-card-actions">
                    <button
                      className={`hl-join ${inside ? "dark" : ""}`}
                      onClick={() => joinRoom(room.id)}
                    >
                      {inside ? "Rejoin room" : "Join room"}
                    </button>
                    <button
                      className="hl-icon-btn"
                      title="Copy room ID"
                      aria-label="Copy room ID"
                      onClick={() => copyId(room.id)}
                    >
                      <Copy size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* state row: loading / create / error */}
        <div className="hl-states">
          {loading && (
            <div className="hl-state loading">
              <div className="hl-loader">
                <i /> <i /> <i />
              </div>
              <div>
                <strong>Scanning streets...</strong>
                <span>Loading nearby rooms state</span>
              </div>
            </div>
          )}

          <div className="hl-state create">
            <div className="hl-state-icon" />
            <div className="hl-state-text">
              <strong>Quiet out there? Start one.</strong>
              <span>Create a nearby room as {username}</span>
            </div>
            <button className="hl-link" onClick={createRoom}>
              Create
            </button>
          </div>

          {error && (
            <div className="hl-state error">
              <div className="hl-state-icon err">
                <WifiOff size={18} />
              </div>
              <div className="hl-state-text">
                <strong>Connection hiccup — retrying</strong>
                <span>Error state · Socket reconnect</span>
              </div>
              <button className="hl-retry" onClick={fetchRooms}>
                Retry
              </button>
            </div>
          )}
        </div>

        <footer className="hl-footer">
          <span>
            Rooms auto-expire when empty · Messages burn 2h after sending
          </span>
          <span className="hl-pager">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
            >
              ‹
            </button>
            Page {safePage} of {totalPages} · Sorted by{" "}
            {filter === "Most alive" ? "activity" : "distance"}
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage(safePage + 1)}
            >
              ›
            </button>
          </span>
        </footer>
      </section>
    </div>
  );
}

export default App;
