import 'package:flutter/material.dart';

const Color kBackground = Color(0xFF0B1628);
const Color kSurface = Color(0xFF13213D);
const Color kBrand = Color(0xFF1B3A6B);
const Color kAccent = Color(0xFFF7841E);
const Color kAccentPressed = Color(0xFFD96F12);
const Color kText = Color(0xFFFFFFFF);
const Color kTextSecondary = Color(0xFFA9B8D0);
const Color kSuccess = Color(0xFF2ECC71);
const Color kWarning = kAccent;
const Color kDanger = Color(0xFFE53935);

Color probColor(int yuzde) {
  if (yuzde >= 50) return kSuccess;
  if (yuzde >= 30) return kWarning;
  return kDanger;
}

ThemeData buildTheme() {
  const colorScheme = ColorScheme.dark(
    primary: kAccent,
    onPrimary: Colors.white,
    secondary: kBrand,
    onSecondary: Colors.white,
    surface: kSurface,
    onSurface: kText,
    error: kDanger,
    onError: Colors.white,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: kBackground,
    appBarTheme: const AppBarTheme(
      backgroundColor: kSurface,
      foregroundColor: kText,
      centerTitle: true,
      elevation: 0,
    ),
    cardTheme: CardThemeData(
      color: kSurface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: kBrand, width: 1),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(
        backgroundColor: WidgetStateProperty.resolveWith<Color>((states) {
          if (states.contains(WidgetState.pressed)) {
            return kAccentPressed;
          }
          return kAccent;
        }),
        foregroundColor: WidgetStateProperty.all<Color>(Colors.white),
        shape: WidgetStateProperty.all<OutlinedBorder>(
          RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ButtonStyle(
        backgroundColor: WidgetStateProperty.resolveWith<Color>((states) {
          if (states.contains(WidgetState.pressed)) {
            return kAccentPressed;
          }
          return kAccent;
        }),
        foregroundColor: WidgetStateProperty.all<Color>(Colors.white),
        shape: WidgetStateProperty.all<OutlinedBorder>(
          RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: kAccent,
        side: const BorderSide(color: kBrand),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: kSurface,
      hintStyle: const TextStyle(color: kTextSecondary),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: kBrand),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: kBrand),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: kAccent, width: 2),
      ),
    ),
  );
}
