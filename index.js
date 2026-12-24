
const express = require("express");
const sql = require("mssql");
const cors = require("cors");
const bcrypt = require("bcrypt");
require("dotenv").config();

const app = express();
const PORT = 8000;

// Middleware
app.use(express.json());
app.use(cors());

const config = process.env.DB_CONNECTION_STRING;

if (!config) {
  throw new Error("DB_CONNECTION_STRING is missing from .env");
}

// Connect to database
async function connectDB() {
  try {
    await sql.connect(config);
    console.log("Connected to SQL Server!");
  } catch (error) {
    console.log("Database connection failed:", error);
  }
}

// Existing routes
app.get("/", (req, res) => {
  res.send("Hello Express");
});

app.get("/about", (req, res) => {
  res.send("this is about route");
});

app.get("/contact", (req, res) => {
  res.send("this is contact route");
});

//user registration

app.post("/api/register", async (req, res) => {
  try {
    const { username, email, passwordHash } = req.body;
    const hashedPassword = await bcrypt.hash(passwordHash, 10);

    // Check whether username or email already exists
    const existingUser = await sql.query`
      SELECT username, email
      FROM Users
      WHERE username = ${username}
      OR email = ${email}
    `;

    if (existingUser.recordset.length > 0) {
      const user = existingUser.recordset[0];

      if (user.username === username) {
        return res.status(409).json({
          message: "Username already exists"
        });
      }

      if (user.email === email) {
        return res.status(409).json({
          message: "Email already registered"
        });
      }
    }

    // Insert new user
    await sql.query`
      INSERT INTO Users (username, email, passwordHash, role)
      VALUES (${username}, ${email}, ${hashedPassword}, 'user')
    `;

    res.status(201).json({
      message: "Registration successful"
    });

  } catch (error) {
    console.log("Registration error:", error);

    // Handle duplicate key errors
    if (error.number === 2627 || error.number === 2601) {
      return res.status(409).json({
        message: "Username or email already exists"
      });
    }

    res.status(500).json({
      message: "Registration failed"
    });
  }
});


//admin access restriction
function isAdmin(req, res, next) {
  if (req.body.role !== "admin") {
    return res.status(403).json({
      message: "Access denied. Admins only."
    });
  }

  next();
}

// GET: Fetch all blogs
app.get("/api/blogs", async (req, res) => {
  try {
    const result = await sql.query("SELECT id, title, subtitle, createdAt, readerPick FROM blogs");

    res.json(result.recordset);
  } catch (error) {
    console.log("Error fetching blogs:", error);
    res.status(500).json({ message: "Error fetching blogs" });
  }
});

//user login
app.post("/api/login", async (req, res) => {
  try {
    const { username, passwordHash } = req.body;

    const result = await sql.query`
      SELECT * FROM Users
      WHERE username = ${username}
    `;

    if (result.recordset.length === 0) {
      return res.status(401).json({
        message: "Invalid username or password"
      });
    }

    const user = result.recordset[0];

    const isPasswordValid = await bcrypt.compare(
      passwordHash,
      user.passwordHash
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Invalid username or password"
      });
    }

    res.json({
      message: "Login successful",
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });

  } catch (error) {
    console.log("Login error:", error);

    res.status(500).json({
      message: "Login failed"
    });
  }
});

// GET: Fetch one blog by ID
app.get("/api/blogs/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    const result = await sql.query`
      SELECT * FROM blogs WHERE id = ${id}
    `;

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Blog not found" });
    }

    res.json(result.recordset[0]);
  } catch (error) {
    console.log("Error fetching blog:", error);
    res.status(500).json({ message: "Error fetching blog" });
  }
});

// POST: Add a new blog
app.post("/api/blogs", isAdmin, async (req, res) => {
  try {
    const { title, subtitle, content, readerPick } = req.body;

    const result = await sql.query`
      INSERT INTO Blogs (title, subtitle, content, readerPick, createdAt)
      OUTPUT INSERTED.*
      VALUES (
        ${title},
        ${subtitle},
        ${content},
        ${readerPick},
        ${new Date()}
      )
    `;

    res.status(201).json(result.recordset[0]);

  } catch (error) {
    console.log("Error creating blog:", error);
    res.status(500).json({ message: "Error creating blog" });
  }
});

// PUT: Update an existing blog
app.put("/api/blogs/:id", isAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, subtitle, content, readerPick } = req.body;

    const result = await sql.query`
      UPDATE Blogs
      SET
        title = ${title},
        subtitle = ${subtitle},
        content = ${content},
        readerPick = ${readerPick}
      OUTPUT INSERTED.*
      WHERE id = ${id}
    `;

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Blog not found" });
    }

    res.json(result.recordset[0]);

  } catch (error) {
    console.log("Error updating blog:", error);
    res.status(500).json({ message: "Error updating blog" });
  }
});

// DELETE: Delete a blog
app.delete("/api/blogs/:id", isAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    const result = await sql.query`
      DELETE FROM Blogs
      OUTPUT DELETED.*
      WHERE id = ${id}
    `;

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Blog not found" });
    }

    res.json({ message: "Blog deleted successfully" });

  } catch (error) {
    console.log("Error deleting blog:", error);
    res.status(500).json({ message: "Error deleting blog" });
  }
});

// Start server
async function startServer() {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
