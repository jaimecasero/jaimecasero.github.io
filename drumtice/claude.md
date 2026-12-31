Simple web application to learn drumming via drum sheet 

* Load predefined midi files
* Export a groove as MIDI in GrooveLab, then tap Load in Drumtice to import the file. Imported tracks stay available until the page is reloaded; their tempo and full sequence are used for practice. GrooveLab's MIDI export does not include flams.
* MIDI imports require a single drum track with notes on a sixteenth-note grid, supported percussion instruments, and no tempo or time signature changes.
* Notes are beamed per beat (dotted quarter in 6/8, 9/8, 12/8), with stems and beams drawn as an SVG overlay
* Filter midi notes based on levels
* On screen pads for playing
* Metronome and bpm selection
* Play note or chord on canvas and dedicated degree buttons
* Play drums with midi device or keyboard 
* Tap the Bluetooth icon to connect a Bluetooth Low Energy MIDI controller directly in a Web Bluetooth browser (such as Chrome on Android), without a separate app. Bluetooth must be enabled and the device advertising its MIDI service. Tap the icon again to disconnect or reconnect. Web Bluetooth requires HTTPS or localhost and device permissions.
* Designed for mobile phones to use thumb finger mainly
* Scoring system based on how similar user input is to midi file

html code at ./drumtice.html
css code at ./drumtice.css
js code at ./drumtice.js
scoring logic at ./drumtice_scoring.js
midis under ./midi
audio under ./audio
images under ./img
* Share: the settings dialog has a button that opens the current groove in GrooveLab (`../groovelab/?g=...`), and Drumtice opens GrooveLab share links (`?g=`) directly. Both use GrooveLab's compact pattern format (up to 4 bars, GrooveLab time signatures).
