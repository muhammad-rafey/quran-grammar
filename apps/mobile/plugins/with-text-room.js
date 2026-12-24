const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

const { assignStylesValue, getAppThemeGroup } = AndroidConfig.Styles;
const textStyle = { name: 'AppText', parent: 'android:Widget.Material.TextView' };

/**
 * Android draws a text only between its side paddings, which cut off what reaches out at the start
 * of a line: in a Nastaliq font «کوئی» read as «لوئی», and «نہیں» lost its dot. But where a text
 * has a shadow, it is drawn as far as the shadow lies. So every text gets one that lies to its
 * right, and can use its padding there for its letters (sideRoom in src/components/text.tsx).
 */
module.exports = (config) =>
  withAndroidStyles(config, (config) => {
    const set = (parent, name, value, targetApi) => {
      config.modResults = assignStylesValue(config.modResults, {
        add: true,
        parent,
        name,
        value,
        targetApi,
      });
    };
    // In pixels: far more than any letter of the largest text needs.
    set(textStyle, 'android:shadowDx', '200');
    // Android draws no shadow with a radius below 0. (With 0 there is none at all, and one that is
    // drawn, even in a transparent colour, takes older phones a second for each step of a scroll.)
    set(textStyle, 'android:shadowRadius', '-1');
    // The colour must not be 0 either.
    set(textStyle, 'android:shadowColor', '#01000000');
    // From Android 15 on, a text would also break its lines by the ink, but React Native measures
    // them without it: the last word could end up in a line for which there is no room.
    set(textStyle, 'android:useBoundsForWidth', 'false', '35');
    set(getAppThemeGroup(), 'android:textViewStyle', `@style/${textStyle.name}`);
    return config;
  });
