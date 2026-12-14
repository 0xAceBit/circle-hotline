const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({
  "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
}[c]));

/**
 * TwiML that hands the call to ConversationRelay. Twilio handles speech
 * recognition, text to speech, interruptions and turn taking; this server
 * only exchanges text over the WebSocket.
 */
export function conversationRelayTwiml(host, greeting) {
  const url = `wss://${host}/ws`;
  const welcome = greeting ??
    "Welcome to the Circle Hotline, one number for every savings circle on every chain. Ask me what circles are hot right now, or name a circle like Torntine.";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${escapeXml(url)}" welcomeGreeting="${escapeXml(welcome)}" interruptible="true" />
  </Connect>
</Response>`;
}
