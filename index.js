
const express = require("express");
const fs = require("fs");
const path = require("path");
const sql = require("mssql");
const cors = require("cors");
const bcrypt = require("bcrypt");
require("dotenv").config();

const app = express();
const PORT = 8000;

// Middleware
app.use(express.json());
app.use(cors());

const DATA_FILE = path.join(__dirname, "data.json");

// Read data from JSON file
function readData() {
  const data = fs.readFileSync(DATA_FILE, "utf-8");
  return JSON.parse(data);
}

// Write data to JSON file
function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const STORAGE_TYPE = process.env.STORAGE_TYPE || "sql";

if (STORAGE_TYPE !== "sql" && STORAGE_TYPE !== "json") {
  throw new Error("Invalid STORAGE_TYPE. Use 'sql' or 'json'.");
}

const config = process.env.DB_CONNECTION_STRING;

if (STORAGE_TYPE === "sql" && !config) {
  throw new Error("DB_CONNECTION_STRING is missing from .env");
}

// Connect to database
async function connectDB() {
  if (STORAGE_TYPE === "json") {
    console.log("Using JSON storage!");
    return;
  }

  try {
    await sql.connect(config);
    console.log("Connected to SQL Server!");
  } catch (error) {
    console.log("Database connection failed:", error);
    throw error;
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

    let existingUser;

    if (STORAGE_TYPE === "sql") {
      const result = await sql.query`
        SELECT username, email
        FROM Users
        WHERE username = ${username}
        OR email = ${email}
      `;

      existingUser = result.recordset[0];

    } else {
      const data = readData();

      existingUser = data.users.find(
        (user) => user.username === username || user.email === email
      );
    }

    if (existingUser) {
      if (existingUser.username === username) {
        return res.status(409).json({
          message: "Username already exists"
        });
      }

      if (existingUser.email === email) {
        return res.status(409).json({
          message: "Email already registered"
        });
      }
    }

    if (STORAGE_TYPE === "sql") {
      await sql.query`
        INSERT INTO Users (username, email, passwordHash, role)
        VALUES (${username}, ${email}, ${hashedPassword}, 'user')
      `;

    } else {
      const data = readData();

      const newId = data.users.length > 0
        ? Math.max(...data.users.map((user) => user.id)) + 1
        : 1;

      const newUser = {
        id: newId,
        username,
        email,
        passwordHash: hashedPassword,
        role: "user"
      };

      data.users.push(newUser);
      writeData(data);
    }

    res.status(201).json({
      message: "Registration successful"
    });

  } catch (error) {
    console.log("Registration error:", error);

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
    let blogs;

    if (STORAGE_TYPE === "sql") {
      const result = await sql.query(
        "SELECT id, title, subtitle, createdAt, readerPick FROM blogs"
      );

      blogs = result.recordset;

    } else {
      const data = readData();
      blogs = data.blogs;
    }

    res.json(blogs);

  } catch (error) {
    console.log("Error fetching blogs:", error);
    res.status(500).json({ message: "Error fetching blogs" });
  }
});

//user login
app.post("/api/login", async (req, res) => {
  try {
    const { username, passwordHash } = req.body;

    let user;

    if (STORAGE_TYPE === "sql") {
      const result = await sql.query`
        SELECT * FROM Users
        WHERE username = ${username}
      `;

      user = result.recordset[0];

    } else {
      const data = readData();

      user = data.users.find(
        (user) => user.username === username
      );
    }

    if (!user) {
      return res.status(401).json({
        message: "Invalid username or password"
      });
    }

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
    let blog;

    if (STORAGE_TYPE === "sql") {
      const result = await sql.query`
        SELECT * FROM blogs WHERE id = ${id}
      `;

      blog = result.recordset[0];

    } else {
      const data = readData();
      blog = data.blogs.find((blog) => blog.id === id);
    }

    if (!blog) {
      return res.status(404).json({ message: "Blog not found" });
    }

    res.json(blog);

  } catch (error) {
    console.log("Error fetching blog:", error);
    res.status(500).json({ message: "Error fetching blog" });
  }
});

// POST: Add a new blog
app.post("/api/blogs", isAdmin, async (req, res) => {
  try {
    const { title, subtitle, content, readerPick } = req.body;

    let newBlog;

    if (STORAGE_TYPE === "sql") {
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

      newBlog = result.recordset[0];

    } else {
      const data = readData();

      const newId = data.blogs.length > 0
        ? Math.max(...data.blogs.map((blog) => blog.id)) + 1
        : 1;

      newBlog = {
        id: newId,
        title,
        subtitle,
        content,
        readerPick,
        createdAt: new Date().toISOString()
      };

      data.blogs.push(newBlog);
      writeData(data);
    }

    res.status(201).json(newBlog);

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

    let updatedBlog;

    if (STORAGE_TYPE === "sql") {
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

      updatedBlog = result.recordset[0];

    } else {
      const data = readData();

      const blog = data.blogs.find((blog) => blog.id === id);

      if (!blog) {
        return res.status(404).json({ message: "Blog not found" });
      }

      blog.title = title;
      blog.subtitle = subtitle;
      blog.content = content;
      blog.readerPick = readerPick;

      writeData(data);

      updatedBlog = blog;
    }

    if (!updatedBlog) {
      return res.status(404).json({ message: "Blog not found" });
    }

    res.json(updatedBlog);

  } catch (error) {
    console.log("Error updating blog:", error);
    res.status(500).json({ message: "Error updating blog" });
  }
});

// DELETE: Delete a blog
app.delete("/api/blogs/:id", isAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (STORAGE_TYPE === "sql") {
      const result = await sql.query`
        DELETE FROM Blogs
        OUTPUT DELETED.*
        WHERE id = ${id}
      `;

      if (result.recordset.length === 0) {
        return res.status(404).json({ message: "Blog not found" });
      }

    } else {
      const data = readData();

      const blogIndex = data.blogs.findIndex(
        (blog) => blog.id === id
      );

      if (blogIndex === -1) {
        return res.status(404).json({ message: "Blog not found" });
      }

      data.blogs.splice(blogIndex, 1);

      writeData(data);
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
