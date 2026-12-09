const fs = require("node:fs");
const path = require("node:path");

const { withDangerousMod, withInfoPlist } = require("expo/config-plugins");

// Pods whose minimum iOS version is above the legacy deployment target.
const EXCLUDED_MODULES = ["@clerk/expo-native-components"];

/** Builds for iPadOS 16 devices: drops iOS 17+ pods and keeps the app running in the background on location updates. */
module.exports = function withIosLegacyDevice(config) {
  config = withInfoPlist(config, (modConfig) => {
    const plist = modConfig.modResults;
    plist.UIBackgroundModes = [...new Set([...(plist.UIBackgroundModes ?? []), "location"])];
    plist.NSLocationWhenInUseUsageDescription =
      "T3 Code uses location updates to stay connected to your servers while in the background.";
    plist.T3LocationKeepAlive = true;
    return modConfig;
  });

  return withDangerousMod(config, [
    "ios",
    (modConfig) => {
      const podfilePath = path.join(modConfig.modRequest.platformProjectRoot, "Podfile");
      const podfile = fs.readFileSync(podfilePath, "utf8");
      const call = /^(\s*)use_expo_modules!\s*$/m;
      if (!call.test(podfile)) {
        throw new Error("withIosLegacyDevice: no bare use_expo_modules! call in the Podfile.");
      }
      const exclude = EXCLUDED_MODULES.map((name) => `'${name}'`).join(", ");
      fs.writeFileSync(
        podfilePath,
        podfile.replace(call, `$1use_expo_modules!(exclude: [${exclude}])`),
      );
      return modConfig;
    },
  ]);
};
