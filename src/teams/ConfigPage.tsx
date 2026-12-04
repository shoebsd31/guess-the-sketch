import { useEffect, useState } from "react";
import { Text, Title2 } from "@fluentui/react-components";

/** Tab configuration page shown when the app is added to a meeting. */
export function ConfigPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const { app, pages } = await import("@microsoft/teams-js");
        await app.initialize();
        pages.config.registerOnSaveHandler((evt) => {
          pages.config
            .setConfig({
              suggestedDisplayName: "Guess the Sketch",
              contentUrl: `${window.location.origin}/?inTeams=1`,
              entityId: "guess-the-sketch",
              websiteUrl: window.location.origin,
            })
            .then(() => evt.notifySuccess())
            .catch((e) => evt.notifyFailure(String(e)));
        });
        pages.config.setValidityState(true);
        app.notifySuccess();
      } finally {
        setReady(true);
      }
    })();
  }, []);

  return (
    <div className="config-page">
      <div className="config-hero">✏️🎨</div>
      <Title2>Guess the Sketch</Title2>
      <Text>
        A quick drawing &amp; guessing game for your meeting. One person draws, everyone else races to guess.
        {ready ? " Select Save to add it to this meeting." : ""}
      </Text>
      <ul className="config-steps">
        <li>Open the app from the meeting toolbar during the call</li>
        <li>Select <b>Share to stage</b> so everyone plays on the big screen</li>
        <li>Join the lobby, and the host presses <b>Start</b></li>
      </ul>
    </div>
  );
}
