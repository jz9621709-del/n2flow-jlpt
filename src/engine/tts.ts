export function speakJapanese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "ja-JP";
    utter.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const jpVoice = voices.find((v) => v.lang.toLowerCase().startsWith("ja"));
    if (jpVoice) utter.voice = jpVoice;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
