const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const { PORT } = require("./config/env");
const healthRoutes = require("./routes/health.routes");
const errorHandler = require("./middleware/errorHandler");

const app = express();

// Security middleware
app.use(helmet());

// Cross-origin configuration
app.use(cors());

// Parse JSON request bodies
app.use(express.json());

// API routes
app.use("/api/v1", healthRoutes);

// Error handler
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

module.exports = app;