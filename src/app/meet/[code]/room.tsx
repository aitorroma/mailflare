"use client";

import { useEffect, useMemo } from "react";
import { RealtimeKitProvider, useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkMeeting } from "@cloudflare/realtimekit-react-ui";
import { useLanguage as createDictionary } from "@cloudflare/realtimekit-ui";
import spanish from "./rtk-es.json";

/** The call itself. Loaded only in the browser: the video SDK needs it. */
export default function Room({ authToken, inSpanish, onError }: { authToken: string; inSpanish: boolean; onError: () => void }) {
	const [meeting, initMeeting] = useRealtimeKitClient();
	const dictionary = useMemo(() => createDictionary(inSpanish ? spanish : {}), [inSpanish]);

	useEffect(() => {
		void initMeeting({ authToken, defaults: { audio: false, video: false } }).catch(onError);
	}, [authToken, initMeeting, onError]);

	return (
		<RealtimeKitProvider value={meeting}>
			<div style={{ height: "100dvh" }}>{meeting && <RtkMeeting mode="fill" meeting={meeting} t={dictionary} showSetupScreen />}</div>
		</RealtimeKitProvider>
	);
}
