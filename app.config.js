// GitHub Pages serves the site under /MochiCam, so the deploy workflow sets BASE_URL=/MochiCam.
// Locally it stays unset and the site lives at the root.
module.exports = ({ config }) => ({
  ...config,
  // the face filters load their model from public/mediapipe, which lives under the base URL on GitHub Pages
  extra: { ...config.extra, baseUrl: process.env.BASE_URL ?? '' },
  experiments: {
    ...config.experiments,
    ...(process.env.BASE_URL ? { baseUrl: process.env.BASE_URL } : {}),
  },
});
