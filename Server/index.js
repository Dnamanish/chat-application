const express = require("express");
const app = express();
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
require("dotenv").config();
const supabase = require("./supabaseClient");
const { generateBriefing } = require("./aiService");

const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(cors());
const server = http.createServer(app);

const roomUsers = {};
const roomTimers = {};

async function deleteExpiredRooms() {
  const now = new Date().toISOString();

  const { data: expiredRooms, error } = await supabase
    .from("rooms")
    .select("id")
    .not("empty_expires_at", "is", null)
    .lte("empty_expires_at", now);

  if (error) {
    console.log("Failed to fetch expired rooms:", error);
    return;
  }

  for (const room of expiredRooms) {
    const { error: messageError } = await supabase
      .from("messages")
      .delete()
      .eq("room_id", room.id);

    if (messageError) {
      console.log("Failed to delete messages:", messageError);
      continue;
    }

    const { error: roomError } = await supabase
      .from("rooms")
      .delete()
      .eq("id", room.id);

    if (roomError) {
      console.log("Failed to delete room:", roomError);
      continue;
    }

    delete roomUsers[room.id];
    delete roomTimers[room.id];

    console.log("Expired room deleted:", room.id);
  }
}

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in KM

  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

//<----> room id generation
app.post("/create-room", async (req, res) => {
  const { latitude, longitude } = req.body;
  if (!latitude || !longitude) {
    return res.status(400).json({ error: "Location required" });
  }

  const { data, error } = await supabase
    .from("rooms")
    .insert([{ latitude, longitude }])
    .select();

  if (error) {
    console.log("Error creating room:", error);
    return res.status(500).json({ error: "Room creation failed" });
  }

  res.json({ roomId: data[0].id });
});

io.on("connection", (socket) => {
  console.log(`User Connected : ${socket.id}`);

  socket.on("join_room", async ({ roomId, username }) => {
    // Prevent duplicate counting if this socket joins again
    if (socket.roomId === roomId) return;

    // If the socket was already in another room, leave it first
    if (socket.roomId) {
      const previousRoom = socket.roomId;

      socket.leave(previousRoom);

      if (roomUsers[previousRoom]) {
        roomUsers[previousRoom].delete(socket.id);

        io.to(previousRoom).emit("room_count", roomUsers[previousRoom].size);
      }
    }

    socket.join(roomId);

    socket.username = username;
    socket.room = roomId;
    socket.roomId = roomId;

    if (!roomUsers[roomId]) {
      roomUsers[roomId] = new Set();
    }

    roomUsers[roomId].add(socket.id);

    // Cancel room deletion timer
    if (roomTimers[roomId]) {
      clearTimeout(roomTimers[roomId]);
      delete roomTimers[roomId];
    }

    const participantCount = roomUsers[roomId].size;

    console.log(`User joined ${roomId}`);
    console.log("Room participants:", participantCount);

    io.to(roomId).emit("room_count", participantCount);

    // Ai shit
    console.log("DEBUG - AI condition reached");
    console.log("DEBUG - Participant count:", participantCount);

    if (participantCount >= 3) {
      try {
        console.log("Generating AI briefing for:", socket.id);

        const { data: messages, error } = await supabase
          .from("messages")
          .select("username, text, created_at")
          .eq("room_id", roomId)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(15);

        if (error) {
          throw error;
        }

        const recentMessages = (messages || []).reverse();

        const briefing = await generateBriefing(recentMessages);

        // Send only to the newly joined participant
        if (socket.connected && socket.roomId === roomId) {
          socket.emit("ai_briefing", { briefing });
        }
      } catch (error) {
        console.error("AI briefing failed:", error.message);

        if (socket.connected) {
          socket.emit("ai_briefing_error", {
            message: "AI briefing is temporarily unavailable.",
          });
        }
      }
    }
  });

  // typing indicator
  socket.on("typing", (roomId) => {
    socket.to(roomId).emit("show_typing", {
      user: socket.username,
    });
  });

  // stop typing event
  socket.on("stop_typing", (roomId) => {
    socket.to(roomId).emit("hide_typing");
  });

  socket.on("send_message", async (data) => {
    const { room, user_id, message, author } = data;

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000 * 2).toISOString(); // 1hr*2=2hr
    const { error } = await supabase.from("messages").insert([
      {
        room_id: room, //"2687ecff-6051-42b1-9a78-9701b3c8bae0"
        user_id: user_id,
        username: author,
        text: message,
        expires_at: expiresAt,
      },
    ]);

    if (error) {
      console.log("Failed to save message", error);
      return;
    }

    socket.to(data.room).emit("received_message", data);
  });

  socket.on("disconnect", () => {
    const room = socket.roomId;

    if (room && roomUsers[room]) {
      roomUsers[room].delete(socket.id);

      const participantCount = roomUsers[room].size;

      if (participantCount === 0) {
        console.log("Room empty. Starting deletion timer:", room);

        roomTimers[room] = setTimeout(
          async () => {
            console.log("Deleting room after 1 hour inactivity:", room);

            try {
              const { error: messageError } = await supabase
                .from("messages")
                .delete()
                .eq("room_id", room);

              if (messageError) {
                console.log("Failed to delete messages:", messageError);
                return;
              }

              const { error: roomError } = await supabase
                .from("rooms")
                .delete()
                .eq("id", room);

              if (roomError) {
                console.log("Failed to delete room:", roomError);
                return;
              }

              console.log("Room and messages deleted successfully:", room);

              delete roomUsers[room];
              delete roomTimers[room];
            } catch (err) {
              console.log("Unexpected error during room deletion:", err);
            }
          },
          60 * 60 * 1000,
        );
      } else {
        io.to(room).emit("room_count", participantCount);
      }
    }

    console.log("User disconnected");
  });
});

app.post("/rooms", async (req, res) => {
  const { latitude, longitude } = req.body;

  if (latitude == null || longitude == null) {
    return res.status(400).json({ error: "Location required" });
  }

  const { data, error } = await supabase.from("rooms").select("*");

  if (error) {
    return res.status(500).json({ error });
  }

  const nearbyRooms = data.filter((room) => {
    if (!room.latitude || !room.longitude) return false;

    const distance = getDistance(
      latitude,
      longitude,
      room.latitude,
      room.longitude,
    );

    return distance <= 5; // 5 KM radius
  });

  res.json(nearbyRooms);
});

deleteExpiredRooms();

setInterval(deleteExpiredRooms, 60 * 1000);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
