export default function handler(req, res) {
  // Call log lives on the voice host; Vercel serves web and API only.
  res.status(200).json({ calls: [], note: "Voice call log is on the long-lived voice host." });
}
