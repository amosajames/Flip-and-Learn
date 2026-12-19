FLIP & LEARN — SITE-WIDE NARRATOR TEST BUILD

Use a GitHub Pages test copy before replacing the working site.
Upload all six HTML files, both JavaScript files, and KOKORO-LICENSE.txt together
to the same published folder. Keep the filenames unchanged. Do not upload
the ZIP itself. This package does not include or replace the separate public sampler.

START: open exam-hub.html. Every page has Read this screen, Stop reading,
reading-speed control, and Read last focused item. Existing question and
answer narration buttons use the same British virtual narrator. Open Full
Explanation or Learn More before using Read this screen to hear its contents.
Navigation and review remain usable even if the narrator is not available.

The first use downloads about 90 MB of voice-model data, plus browser runtime
files. Try over Wi-Fi. After the download, wait for narration to begin.
Speech is generated in the browser; the question text is not sent to a
speech service. The browser contacts the model and runtime hosts for files.
Older phones may not have enough memory. There is no automatic switch back
to a robotic voice. The existing one-card prerecorded preview is unchanged.

SMOKE TEST BEFORE REPLACING PRODUCTION:
1. iPhone or iPad Safari: open the hub, Read this screen, then Stop.
2. School Practice: read a question and choices. Answer it, open Full
   Explanation and Learn More, then Read this screen.
3. Study cards and exam-format practice: check a passage, choices, and
   revealed feedback. Check Stop and the reading-speed control.
4. Mini-mock and full CCRC/CCRP: check that time keeps running and that
   correct answers/explanations are not spoken before score/review.
5. Change pages during narration and verify the old audio stops.

The six source pages keep the prior question data. The narrator's rendering
logic was tested with simulated audio; real-device voice initialization,
load time, playback and pronunciation need testing before launch.

Narrator: Kokoro model, British voice bm_george, Apache 2.0.
Bundled runtime: kokoro-js 1.2.1 (see KOKORO-LICENSE.txt).
Model: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX
