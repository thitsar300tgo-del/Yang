import spinWheelImg from '../../assets/images/spin_wheel_hub_1798712639679.jpg';
import diamondRainCatchImg from '../../assets/images/diamond_rain_catch_1798640246257.jpg';
import lanternSkyRunnerImg from '../../assets/images/lantern_sky_runner_1798640246325.jpg';
import lethweiComboClashImg from '../../assets/images/lethwei_combo_clash_1798640246920.jpg';
import thingyanSplashBattleImg from '../../assets/images/thingyan_splash_battle_1798640247292.jpg';
import type { ActiveMiniGameId, MiniGameId } from '../../types/store';

export const MINI_GAME_ARTWORK: Record<ActiveMiniGameId, string> & Partial<Record<MiniGameId, string>> = {
  spinWheel: spinWheelImg,
  diamondRainCatch: diamondRainCatchImg,
  lanternSkyRunner: lanternSkyRunnerImg,
  lethweiComboClash: lethweiComboClashImg,
  thingyanSplashBattle: thingyanSplashBattleImg,
};

