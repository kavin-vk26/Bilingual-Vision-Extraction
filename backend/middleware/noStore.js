function noStoreHeaders(req, res, next) {
    res.set("Cache-Control", "no-store");
    res.set("Pragma", "no-cache");
    return next();
}

module.exports = noStoreHeaders;
