import 'package:flutter/material.dart';
import 'screens/splash.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const SuperLigApp());
}

class SuperLigApp extends StatelessWidget {
  const SuperLigApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Anında Maç Analizi',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      home: const SplashScreen(),
    );
  }
}
