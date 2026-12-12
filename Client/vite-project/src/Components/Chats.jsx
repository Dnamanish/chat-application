import React, { useState, useEffect, useRef } from "react";
import { MapPin, LogOut, Send, X } from "lucide-react";
import { supabase } from "../supabaseClient";
import { getAnonUserId } from "../utils/anonUser";
import "../Components/Chat.css";

const TTL = 2 * 60 * 60 * 1000; // messages live for 2h
const AVATAR_COLORS = [
  "#cfc9ad",
  "#e4c3b4",
  "#c3d0dc",
  "#d8cdb1",
  "#c9c3d6",
  "#c4d3c1",
];

const colorFor = (name = "") =>
  AVATAR_COLORS[
    [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length
  ];
const initial = (name = "?") => name.trim().slice(0, 1).toUpperCase();
const displayName = (name = "") =>
  name.replace(/\s*[·•]\s*#\d+\s*$/, "").trim();
const fmtTime = (ts) =>
  new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const Chats = ({
  socket,
  username,
  roomId,
  roomName, // optional
  location = "Nearby", // optional
  distance, // optional, in km
  expiresAt, // optional, timestamp in ms
  onLeave, // optional
}) => {
  const [currentMessage, setcurrentMessage] = useState("");
  const [messageList, setmessageList] = useState([]);
  const bottomRef = useRef(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingUser, setTypingUser] = useState("");
  const [aiBriefing, setAiBriefing] = useState("");
  const [showAiBriefing, setShowAiBriefing] = useState(true);

  // UI-only state
  const [unreadId, setUnreadId] = useState(null);
  const scrollRef = useRef(null);
  const nearBottom = useRef(true);

  const typingTimeoutRef = useRef(null);

  const userId = getAnonUserId();

  const sendMessage = async () => {
    if (currentMessage !== "") {
      const messageData = {
        id: Date.now(),
        room: roomId,
        author: username,
        message: currentMessage,
        time:
          new Date(Date.now()).getHours() +
          ":" +
          new Date(Date.now()).getMinutes(),
        user_id: userId,
      };

      await socket.emit("send_message", messageData);

      nearBottom.current = true;
      setmessageList((list) => [
        ...list,
        { ...messageData, ts: Date.now(), expiresAt: Date.now() + TTL },
      ]);

      setcurrentMessage("");
    }
  };

  useEffect(() => {
    if (!roomId) return;

    const loadMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("room_id", roomId)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: true });

      if (error) {
        console.log("Error loading messages :", error);
        return;
      }

      const formatted = data.map((msg) => ({
        id: msg.id,
        room: msg.room_id,
        author: msg.username,
        message: msg.text,
        time:
          new Date(msg.created_at).getHours() +
          ":" +
          new Date(msg.created_at).getMinutes(),
        user_id: msg.user_id,
        ts: new Date(msg.created_at).getTime(),
        expiresAt: msg.expires_at
          ? new Date(msg.expires_at).getTime()
          : new Date(msg.created_at).getTime() + TTL,
      }));

      setmessageList(formatted);
    };

    loadMessages();
  }, [roomId]);

  useEffect(() => {
    socket.on("show_typing", (data) => {
      setTypingUser(data.user);
    });

    socket.on("hide_typing", () => {
      setTypingUser("");
    });

    return () => {
      socket.off("show_typing");
      socket.off("hide_typing");
    };
  }, [socket]);

  useEffect(() => {
    socket.on("room_count", (count) => {
      setOnlineCount(count);
    });

    return () => {
      socket.off("room_count");
    };
  }, [socket]);

  useEffect(() => {
    const handler = (data) => {
      setmessageList((list) => [
        ...list,
        { ...data, ts: Date.now(), expiresAt: Date.now() + TTL },
      ]);
      if (!nearBottom.current) setUnreadId((u) => u ?? data.id);
    };

    socket.on("received_message", handler);

    return () => {
      socket.off("received_message", handler);
    };
  }, [socket]);

  // AI shit
  useEffect(() => {
    const handleAIBriefing = ({ briefing }) => {
      setAiBriefing(briefing);
      setShowAiBriefing(true);
    };

    const handleAIBriefingError = ({ message }) => {
      console.log(message);
    };

    socket.on("ai_briefing", handleAIBriefing);
    socket.on("ai_briefing_error", handleAIBriefingError);

    return () => {
      socket.off("ai_briefing", handleAIBriefing);
      socket.off("ai_briefing_error", handleAIBriefingError);
    };
  }, [socket]);

  // scroll to newest message (only if already at the bottom, or I just sent)
  useEffect(() => {
    if (nearBottom.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messageList, typingUser]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom.current && unreadId) setUnreadId(null);
  };

  const leave = () => (onLeave ? onLeave() : window.location.reload());

  /* ---------- derived ---------- */
  const names = [...new Set(messageList.map((m) => m.author))].slice(0, 4);
  const unreadIndex = unreadId
    ? messageList.findIndex((m) => m.id === unreadId)
    : -1;
  const title = roomName || `Room ${String(roomId || "").slice(0, 6)}`;
  const distLabel =
    typeof distance === "number" ? `${distance.toFixed(1)} km` : null;

  return (
    <div className="ch">
      <div className="ch-shell">
        {/* ================= ROOM BAR ================= */}
        <header className="ch-room">
          <div className="ch-room-l">
            <span className="ch-room-icon">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M4 5.5C4 4.67 4.67 4 5.5 4H15C15.83 4 16.5 4.67 16.5 5.5V12C16.5 12.83 15.83 13.5 15 13.5H9L5 17V13.5H5.5C4.67 13.5 4 12.83 4 12V5.5Z"
                  stroke="#D9541E"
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
            </span>
            <div className="ch-room-text">
              <div className="ch-room-title">
                <h1>{title}</h1>
                <span className="ch-live">
                  <i /> LIVE
                </span>
              </div>
              <span className="ch-loc">
                <MapPin size={11} /> {location}
                {distLabel && ` • ~${distLabel} away`}
              </span>
            </div>
          </div>

          <div className="ch-room-r">
            <span className="ch-people">
              <span className="ch-stack">
                {names.map((n) => (
                  <b key={n} style={{ background: colorFor(n) }}>
                    {initial(n)}
                  </b>
                ))}
              </span>
              <em>{onlineCount} strangers nearby</em>
            </span>

            <button className="ch-leave" onClick={leave}>
              <LogOut size={13} /> Leave
            </button>
          </div>
        </header>

        {/* ================= AI BRIEFING ================= */}
        {aiBriefing && showAiBriefing && (
          <div className="ch-ai-briefing">
            <div className="ch-ai-briefing-head">
              <strong>Quick catch-up</strong>
              <button
                type="button"
                className="ch-ai-close"
                onClick={() => setShowAiBriefing(false)}
                aria-label="Dismiss AI briefing"
                title="Dismiss briefing"
              >
                <X size={15} />
              </button>
            </div>
            <p>{aiBriefing}</p>
          </div>
        )}

        {/* ================= CONVERSATION ================= */}
        <main className="ch-scroll" ref={scrollRef} onScroll={onScroll}>
          <div className="ch-thread">
            {messageList.length === 0 && (
              <div className="ch-empty">
                <h3>It’s quiet in here</h3>
                <p>Say something kind. You’re a ghost until you speak.</p>
              </div>
            )}

            {messageList.map((m, i) => {
              const mine = userId === m.user_id;
              return (
                <React.Fragment key={m.id}>
                  {i === unreadIndex && (
                    <div className="ch-unread">
                      <span>
                        {messageList.length - unreadIndex} unread{" "}
                        {messageList.length - unreadIndex === 1
                          ? "message"
                          : "messages"}
                      </span>
                    </div>
                  )}

                  <div className={`ch-row ${mine ? "mine" : ""}`}>
                    <div className="ch-col">
                      <div className="ch-who">
                        {mine ? (
                          <>
                            <strong>You</strong>
                            <span>{m.ts ? fmtTime(m.ts) : m.time}</span>
                          </>
                        ) : (
                          <>
                            <strong>{displayName(m.author)}</strong>
                            <span>{m.ts ? fmtTime(m.ts) : m.time}</span>
                          </>
                        )}
                      </div>

                      <div className="ch-bubble">{m.message}</div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {typingUser && (
              <div className="ch-row ch-typing-row">
                <b
                  className="ch-av"
                  style={{ background: colorFor(typingUser) }}
                >
                  {initial(typingUser)}
                </b>

                <span className="ch-typing">
                  {displayName(typingUser)} is typing
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </main>

        {/* ================= COMPOSER ================= */}
        <footer className="ch-composer">
          <div className="ch-input-wrap">
            <input
              type="text"
              value={currentMessage}
              placeholder="Say something kind, stranger..."
              onChange={(e) => {
                setcurrentMessage(e.target.value);

                // Clear previous timer
                if (typingTimeoutRef.current) {
                  clearTimeout(typingTimeoutRef.current);
                }

                socket.emit("typing", roomId);

                typingTimeoutRef.current = setTimeout(() => {
                  socket.emit("stop_typing", roomId);
                }, 1000);
              }}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            />

            <button
              className="ch-send"
              onClick={sendMessage}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </div>

          <div className="ch-foot">
            <span>
              Press <kbd>Enter</kbd> to send
            </span>
            <span>
              Messages auto-destruct in 2h. Ephemeral persona resets every room.
            </span>
          </div>
        </footer>
      </div>

      <div className="ch-bottom">
        <span>PROXIMITY-ENCRYPTED • EPHEMERAL STREAM</span>
        <span>DISAPPEARS ON EXIT</span>
      </div>
    </div>
  );
};

export default Chats;
