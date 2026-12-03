import { Composition } from "remotion";
import { DEMO_EPISODE } from "../data/demo-episode";
import { DEFAULT_PRESET_ID, getPreset } from "../presets";
import { EPISODE_COMPOSITION_ID } from "./composition-id";
import {
  calculateEpisodeMetadata,
  EpisodeComposition,
} from "./EpisodeComposition";

export const RemotionRoot = () => (
  <Composition
    id={EPISODE_COMPOSITION_ID}
    component={EpisodeComposition}
    defaultProps={{
      episode: DEMO_EPISODE,
      preset: getPreset(DEFAULT_PRESET_ID),
    }}
    calculateMetadata={calculateEpisodeMetadata}
  />
);
