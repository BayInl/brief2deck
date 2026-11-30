import { render } from "preact";
import "./styles/app.css";
import "./styles/slide.css";
import "./styles/editor.css";
import "./styles/screens.css";
import { App } from "./ui/App";

render(<App />, document.getElementById("root")!);
