Simple web application to learn drumming via drum sheet 

* Load predefined midi files
* Filter midi notes based on levels
* On screen pads for playing
* Metronome and bpm selection
* Play note or chord on canvas and dedicated degree buttons
* Play drums with midi device or keyboard 
* Tap Bluetooth MIDI to connect a Bluetooth Low Energy MIDI controller directly in a Web Bluetooth browser (such as Chrome on Android), without a separate app. Bluetooth must be enabled and the device advertising its MIDI service. Tap Disconnect BT to disconnect; tap Bluetooth MIDI again to reconnect. Web Bluetooth requires HTTPS or localhost and device permissions.
* Alternatively, connect MIDI using the operating system or a MIDI bridge app, then tap MIDI to grant browser access. Web MIDI requires HTTPS or localhost and a supported browser; the browser may not show a prompt if access was already granted. Avoid connecting the same controller both ways, which can duplicate notes.
* Designed for mobile phones to use thumb finger mainly
* Scoring system based on how similar user input is to midi file

html code at ./drumtice.html
css code at ./drumtice.css
js code at ./drumtice.js
scoring logic at ./drumtice_scoring.js
midis under ./midi
audio under ./audio
images under ./img
