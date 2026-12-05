import 'package:flutter/material.dart';
import 'screens/home.dart';
import 'storage.dart';
import 'theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final initialThemeMode = await AppStorage.instance.themeMode();
  SuperLigApp.themeNotifier.value = initialThemeMode;
  runApp(const SuperLigApp());
}

class SuperLigApp extends StatefulWidget {
  const SuperLigApp({super.key});

  static final ValueNotifier<ThemeMode> themeNotifier =
      ValueNotifier<ThemeMode>(ThemeMode.system);

  @override
  State<SuperLigApp> createState() => _SuperLigAppState();
}

class _SuperLigAppState extends State<SuperLigApp> {
  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: SuperLigApp.themeNotifier,
      builder: (context, currentThemeMode, child) {
        return MaterialApp(
          title: 'Süper Lig Maç Analizi',
          debugShowCheckedModeBanner: false,
          theme: buildTheme(Brightness.light),
          darkTheme: buildTheme(Brightness.dark),
          themeMode: currentThemeMode,
          home: const HomeScreen(),
        );
      },
    );
  }
}
