const app = require("./app");
const { PORT } = require("./config/env");

const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

module.exports = server;
