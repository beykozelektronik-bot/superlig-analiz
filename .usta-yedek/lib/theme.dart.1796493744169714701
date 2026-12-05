import 'package:flutter/material.dart';

const Color kPrimary = Color(0xFF0B6E4F);
const Color kSecondary = Color(0xFFF2A900);
const Color kBackgroundLight = Color(0xFFF5F7F6);
const Color kBackgroundDark = Color(0xFF0F1512);

ThemeData buildTheme(Brightness b) {
  final isDark = b == Brightness.dark;
  final colorScheme = ColorScheme.fromSeed(
    seedColor: kPrimary,
    brightness: b,
    primary: kPrimary,
    secondary: kSecondary,
    surface: isDark ? const Color(0xFF18221D) : Colors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: b,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: isDark ? kBackgroundDark : kBackgroundLight,
    appBarTheme: AppBarTheme(
      backgroundColor: isDark ? const Color(0xFF141C18) : kPrimary,
      foregroundColor: Colors.white,
      centerTitle: true,
      elevation: 0,
    ),
    cardTheme: CardThemeData(
      color: isDark ? const Color(0xFF1A241F) : Colors.white,
      elevation: 2,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: kPrimary,
        foregroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
        ),
      ),
    ),
  );
}
