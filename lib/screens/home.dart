import 'package:flutter/material.dart';
import '../api/sunucu.dart';
import '../data/repository.dart';
import '../data/leagues.dart';
import '../models.dart';
import '../storage.dart';
import '../sporlar.dart';
import '../widgets/footer.dart';
import '../theme.dart';
import 'analysis.dart';
import 'favorites.dart';
import '../guncelleme.dart';
import '../bildirim.dart';
import 'auth.dart';
import 'credits.dart';
import 'history.dart';
import 'settings.dart';

class HomeScreen extends StatefulWidget {
  final Repository? repository;
  final List<League>? catalog;
  final String spor; // açılışta seçili spor

  const HomeScreen({super.key, this.repository, this.catalog, this.spor = 'futbol'});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final Repository _repository;
  List<League> _allLeagues = [];
  List<String> _favoriteSlugs = [];
  
  League? _selectedLeague; // null ise 'Bugün'
  bool _isLoadingLeagues = true;
  
  late Future<List<Match>> _matchesFuture;
  Match? _selectedMatch;
  
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  // Spor seçimi: futbol eski akışla, diğerleri sunucudaki listeyle
  late String _spor = widget.spor;
  Future<SporListesi>? _sporFuture;
  int _sporGun = 0; // 0: tümü, 1: bugün, 2: yarın
  String? _sporLig; // seçili lig (ligSlug); null ise tüm ligler

  void _sporSec(String kod) {
    if (kod == _spor) return;
    setState(() {
      _spor = kod;
      _selectedMatch = null;
      _sporGun = 0;
      _sporLig = null;
    });
    _loadMatches();
  }

  @override
  void initState() {
    super.initState();
    _repository = widget.repository ?? Repository();
    _searchController.addListener(() {
      setState(() {
        _searchQuery = _searchController.text.trim().toLowerCase();
      });
    });
    _initData();
    _krediYukle();
    _favorileriYukle();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) guncellemeKontrol(context);
      bildirimBaslat();
    });
  }

  // Favori maçlar (yıldız dolu görünsün diye kimlikleri tutulur)
  final Set<String> _favoriIdler = {};
  Future<void> _favorileriYukle() async {
    try {
      final liste = await SunucuApi.instance.favoriler();
      if (!mounted) return;
      setState(() {
        _favoriIdler
          ..clear()
          ..addAll(liste.map((f) => '${f.mac['id']}'));
      });
    } catch (_) {/* giriş yoksa ya da ağ hatası: yıldızlar boş kalır */}
  }

  Future<void> _favoriEkle(Match m) async {
    final mesaj = ScaffoldMessenger.of(context);
    try {
      await SunucuApi.instance.favoriEkle(m);
      if (!mounted) return;
      setState(() => _favoriIdler.add(m.id));
      mesaj.showSnackBar(const SnackBar(content: Text("Favorilere eklendi. İlk 11 açıklanınca analiz otomatik yapılır ve bildirim gelir.")));
    } catch (e) {
      mesaj.showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Widget _favoriYildizi(Match m) {
    final secili = _favoriIdler.contains(m.id);
    return IconButton(
      tooltip: secili ? 'Favorilerde' : 'Favorilere ekle',
      visualDensity: VisualDensity.compact,
      icon: Icon(secili ? Icons.star : Icons.star_border, color: kAccent, size: 20),
      onPressed: secili ? null : () => _favoriEkle(m),
    );
  }

  String? _kredi;

  /// Bakiye üst çubukta gösterilir. Ekran testlerinde (oturum yokken) sunucuya gidilmez.
  Future<void> _krediYukle() async {
    try {
      if (!await SunucuApi.instance.oturumVar()) return;
      final k = await SunucuApi.instance.ben();
      if (mounted) setState(() => _kredi = k.bakiyeYazi);
    } on SunucuHata catch (e) {
      if (!mounted || !e.oturumYok) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute<void>(builder: (_) => const AuthScreen(mesaj: 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.')),
        (_) => false,
      );
    } catch (_) {}
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _initData() async {
    setState(() {
      _isLoadingLeagues = true;
    });

    try {
      final leagues = widget.catalog ?? await LeagueCatalog.load();
      final favs = await AppStorage.instance.favorites();
      
      setState(() {
        _allLeagues = leagues;
        _favoriteSlugs = favs;
        _isLoadingLeagues = false;
      });
      
      _loadMatches();
    } catch (_) {
      setState(() {
        _isLoadingLeagues = false;
        _matchesFuture = Future.value([]);
      });
    }
  }

  void _loadMatches() {
    if (_spor != 'futbol') {
      setState(() {
        _selectedMatch = null;
        _sporFuture = SunucuApi.instance.sporMaclari(_spor);
      });
      return;
    }
    setState(() {
      _selectedMatch = null;
      if (_selectedLeague == null) {
        _matchesFuture = _repository.today(_allLeagues);
      } else {
        _matchesFuture = _repository.upcoming(_selectedLeague!);
      }
    });
  }

  Future<void> _refreshFavorites() async {
    final favs = await AppStorage.instance.favorites();
    setState(() {
      _favoriteSlugs = favs;
    });
  }

  String _formatDate(DateTime date) {
    final local = date.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final year = local.year.toString();
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '$day.$month.$year $hour:$minute';
  }

  Widget _buildTeamLogo(String? logoUrl, [String spor = 'futbol']) {
    final ikon = sporBul(spor).ikon;
    if (logoUrl == null || logoUrl.trim().isEmpty) {
      return CircleAvatar(
        radius: 20,
        backgroundColor: kBrand,
        child: Icon(ikon, size: 22, color: kText),
      );
    }
    return ClipOval(
      child: Image.network(
        logoUrl,
        width: 40,
        height: 40,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) {
          return CircleAvatar(
            radius: 20,
            backgroundColor: kBrand,
            child: Icon(ikon, size: 22, color: kText),
          );
        },
      ),
    );
  }

  Widget _buildLeagueLogo(String? logoUrl) {
    if (logoUrl == null || logoUrl.trim().isEmpty) {
      return const Icon(Icons.emoji_events, size: 20, color: kAccent);
    }
    return Image.network(
      logoUrl,
      width: 22,
      height: 22,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) {
        return const Icon(Icons.emoji_events, size: 20, color: kAccent);
      },
    );
  }

  Widget _buildMatchCard(Match match) {
    final isSelected = _selectedMatch?.id == match.id;
    final theme = Theme.of(context);

    return Card(
      elevation: isSelected ? 4 : 0,
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: isSelected ? kAccent : kBrand,
          width: isSelected ? 2 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () {
          setState(() {
            _selectedMatch = match;
          });
        },
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (match.futbol) _favoriYildizi(match),
                  const Icon(
                    Icons.schedule,
                    size: 14,
                    color: kTextSecondary,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    _formatDate(match.date),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: kTextSecondary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if ((_selectedLeague == null || !match.futbol) && match.leagueName.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    const Text('•', style: TextStyle(color: kTextSecondary)),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        match.leagueName,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: kAccent,
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 14),
              if (match.spor == 'at')
                Column(
                  children: [
                    Text(match.home.name,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800, color: kText)),
                    const SizedBox(height: 4),
                    Text('${match.away.name}${match.stage.isEmpty ? '' : '\n${match.stage}'}',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(color: kTextSecondary)),
                  ],
                )
              else
              Row(
                children: [
                  Expanded(
                    child: Column(
                      children: [
                        _buildTeamLogo(match.home.logo, match.spor),
                        const SizedBox(height: 8),
                        Text(
                          match.home.name,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: kText,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8.0),
                    child: Text(
                      'VS',
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: kAccent,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        _buildTeamLogo(match.away.logo, match.spor),
                        const SizedBox(height: 8),
                        Text(
                          match.away.name,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: kText,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showAllLeaguesModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: kBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (BuildContext context, StateSetter setModalState) {
            String modalSearch = '';
            return DraggableScrollableSheet(
              initialChildSize: 0.85,
              minChildSize: 0.5,
              maxChildSize: 0.95,
              expand: false,
              builder: (context, scrollController) {
                return Column(
                  children: [
                    const SizedBox(height: 12),
                    Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: kBrand,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                    const Padding(
                      padding: EdgeInsets.all(16.0),
                      child: Text(
                        'Lig Seçin',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: kText,
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                      child: TextField(
                        onChanged: (val) {
                          setModalState(() {
                            modalSearch = val.trim().toLowerCase();
                          });
                        },
                        decoration: const InputDecoration(
                          hintText: 'Lig veya ülke ara...',
                          prefixIcon: Icon(Icons.search, color: kTextSecondary),
                        ),
                      ),
                    ),
                    Expanded(
                      child: ListView(
                        controller: scrollController,
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (_favoriteSlugs.isNotEmpty) ...[
                            const Text(
                              'Favori Ligler',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: kAccent,
                              ),
                            ),
                            const SizedBox(height: 8),
                            ..._allLeagues
                                .where((l) => _favoriteSlugs.contains(l.slug))
                                .where((l) =>
                                    modalSearch.isEmpty ||
                                    l.name.toLowerCase().contains(modalSearch) ||
                                    l.country.toLowerCase().contains(modalSearch))
                                .map((l) => _buildLeagueListTile(l, setModalState)),
                            const Divider(height: 24, color: kBrand),
                          ],
                          const Text(
                            'Tüm Ligler',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: kTextSecondary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._allLeagues
                              .where((l) =>
                                  modalSearch.isEmpty ||
                                  l.name.toLowerCase().contains(modalSearch) ||
                                  l.country.toLowerCase().contains(modalSearch))
                              .map((l) => _buildLeagueListTile(l, setModalState)),
                        ],
                      ),
                    ),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }

  Widget _buildLeagueListTile(League league, StateSetter setModalState) {
    final isFav = _favoriteSlugs.contains(league.slug);
    return ListTile(
      leading: league.flagUrl != null
          ? Image.network(league.flagUrl!, width: 24, height: 16, fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => const Icon(Icons.public, size: 20, color: kTextSecondary))
          : const Icon(Icons.public, size: 20, color: kTextSecondary),
      title: Text(
        league.name,
        style: const TextStyle(fontWeight: FontWeight.w600, color: kText),
      ),
      subtitle: Text(
        league.country,
        style: const TextStyle(fontSize: 12, color: kTextSecondary),
      ),
      trailing: IconButton(
        icon: Icon(
          isFav ? Icons.star : Icons.star_border,
          color: isFav ? kAccent : kTextSecondary,
        ),
        onPressed: () async {
          List<String> newFavs = List.from(_favoriteSlugs);
          if (isFav) {
            newFavs.remove(league.slug);
          } else {
            newFavs.add(league.slug);
          }
          await AppStorage.instance.setFavorites(newFavs);
          setModalState(() {
            _favoriteSlugs = newFavs;
          });
          setState(() {
            _favoriteSlugs = newFavs;
          });
        },
      ),
      onTap: () {
        Navigator.pop(context);
        setState(() {
          _selectedLeague = league;
        });
        _loadMatches();
      },
    );
  }

  Widget _buildLeagueSelectorBar() {
    final popularSlugs = LeagueCatalog.popular;
    final popularLeagues = _allLeagues.where((l) => popularSlugs.contains(l.slug)).toList();
    
    // Sıralama popular listesindeki sıraya göre
    popularLeagues.sort((a, b) {
      int indexA = popularSlugs.indexOf(a.slug);
      int indexB = popularSlugs.indexOf(b.slug);
      return indexA.compareTo(indexB);
    });

    return SizedBox(
      height: 52,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        children: [
          // 'Tüm ligler' butonu
          ActionChip(
            avatar: const Icon(Icons.list, size: 16, color: kAccent),
            label: const Text('Tüm ligler', style: TextStyle(fontWeight: FontWeight.w700)),
            backgroundColor: kSurface,
            side: const BorderSide(color: kBrand),
            onPressed: _showAllLeaguesModal,
          ),
          const SizedBox(width: 8),
          // 'Bugün' chip'i
          ChoiceChip(
            label: const Text('Bugün', style: TextStyle(fontWeight: FontWeight.w700)),
            selected: _selectedLeague == null,
            selectedColor: kAccent,
            backgroundColor: kSurface,
            labelStyle: TextStyle(color: _selectedLeague == null ? Colors.white : kText),
            side: const BorderSide(color: kBrand),
            onSelected: (selected) {
              if (selected) {
                setState(() {
                  _selectedLeague = null;
                });
                _loadMatches();
              }
            },
          ),
          const SizedBox(width: 8),
          // Favoriler ve popülerler
          ...popularLeagues.map((league) {
            final isSelected = _selectedLeague?.slug == league.slug;
            return Padding(
              padding: const EdgeInsets.only(right: 8.0),
              child: ChoiceChip(
                avatar: league.logo != null && league.logo!.isNotEmpty
                    ? _buildLeagueLogo(league.logo)
                    : (league.flagUrl != null
                        ? Image.network(league.flagUrl!, width: 16, height: 12, fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => const Icon(Icons.sports_soccer, size: 16))
                        : const Icon(Icons.sports_soccer, size: 16)),
                label: Text(league.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                selected: isSelected,
                selectedColor: kAccent,
                backgroundColor: kSurface,
                labelStyle: TextStyle(color: isSelected ? Colors.white : kText),
                side: const BorderSide(color: kBrand),
                onSelected: (selected) {
                  if (selected) {
                    setState(() {
                      _selectedLeague = league;
                    });
                    _loadMatches();
                  }
                },
              ),
            );
          }),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Anında Maç Analizi', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          TextButton.icon(
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const CreditsScreen()),
              );
              _krediYukle();
            },
            icon: const Icon(Icons.account_balance_wallet_outlined, color: kAccent),
            label: Text(
              _kredi == null ? 'Kredi' : '$_kredi',
              style: const TextStyle(color: kAccent, fontWeight: FontWeight.w800),
            ),
          ),
          TextButton.icon(
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const FavoritesScreen()),
              );
              _favorileriYukle();
            },
            icon: const Icon(Icons.star, color: kAccent),
            label: const Text('Favorilerim', style: TextStyle(color: kAccent, fontWeight: FontWeight.w700)),
          ),
          IconButton(
            tooltip: 'Yenile',
            icon: const Icon(Icons.refresh),
            onPressed: _loadMatches,
          ),
          IconButton(
            tooltip: 'Geçmiş Analizler',
            icon: const Icon(Icons.history),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const HistoryScreen()),
              );
            },
          ),
          IconButton(
            tooltip: 'Hesabım',
            icon: const Icon(Icons.person_outline),
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SettingsScreen()),
              );
              _refreshFavorites();
              _krediYukle();
            },
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(
            children: [
              _buildSporBar(),
              if (!_isLoadingLeagues && _spor == 'futbol') _buildLeagueSelectorBar(),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                child: TextField(
                  controller: _searchController,
                  decoration: InputDecoration(
                    hintText: _spor == 'at'
                        ? 'Hipodrom veya koşu ara...'
                        : _spor == 'tenis'
                            ? 'Oyuncu veya turnuva ara...'
                            : 'Takım veya lig adı ile ara...',
                    prefixIcon: const Icon(Icons.search, color: kTextSecondary),
                  ),
                ),
              ),
              Expanded(
                child: _spor != 'futbol'
                    ? _buildSporListesi()
                    : _isLoadingLeagues
                    ? const Center(child: CircularProgressIndicator(color: kAccent))
                    : FutureBuilder<List<Match>>(
                        future: _matchesFuture,
                        builder: (context, snapshot) {
                          if (snapshot.connectionState == ConnectionState.waiting) {
                            return const Center(
                              child: CircularProgressIndicator(color: kAccent),
                            );
                          }

                          if (snapshot.hasError) {
                            return Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24.0),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.error_outline,
                                      size: 48,
                                      color: kDanger,
                                    ),
                                    const SizedBox(height: 16),
                                    Text(
                                      'Maç verileri yüklenirken bir sorun oluştu.',
                                      textAlign: TextAlign.center,
                                      style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: kText),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton.icon(
                                      onPressed: _loadMatches,
                                      icon: const Icon(Icons.refresh),
                                      label: const Text('Tekrar dene'),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }

                          var matches = snapshot.data ?? [];

                          // Arama filtreleme
                          if (_searchQuery.isNotEmpty) {
                            matches = matches.where((m) {
                              final homeMatch = m.home.name.toLowerCase().contains(_searchQuery);
                              final awayMatch = m.away.name.toLowerCase().contains(_searchQuery);
                              final leagueMatch = m.leagueName.toLowerCase().contains(_searchQuery);
                              return homeMatch || awayMatch || leagueMatch;
                            }).toList();
                          }

                          if (matches.isEmpty) {
                            return Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24.0),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.event_busy,
                                      size: 48,
                                      color: kTextSecondary,
                                    ),
                                    const SizedBox(height: 16),
                                    Text(
                                      _selectedLeague == null
                                          ? 'Bugün oynanacak maç bulunamadı.'
                                          : 'Bu ligde yaklaşan maç bulunamadı.',
                                      textAlign: TextAlign.center,
                                      style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: kTextSecondary),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton.icon(
                                      onPressed: _loadMatches,
                                      icon: const Icon(Icons.refresh),
                                      label: const Text('Yenile'),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }

                          // 'Bugün': Süper Lig, favoriler, Türkiye, Uluslararası, diğer ülkeler.
                          if (_selectedLeague == null && _searchQuery.isEmpty) {
                            String ulke(Match m) => League(slug: m.leagueSlug, name: m.leagueName).country;
                            int sira(Match m) {
                              if (m.leagueSlug == 'tur.1') return 0;
                              if (_favoriteSlugs.contains(m.leagueSlug)) return 1;
                              if (ulke(m) == 'Türkiye') return 2;
                              if (ulke(m) == 'Uluslararası') return 3;
                              return 4;
                            }

                            final sirali = List<Match>.of(matches)
                              ..sort((a, b) {
                                var c = sira(a).compareTo(sira(b));
                                if (c == 0) c = ulke(a).compareTo(ulke(b));
                                if (c == 0) c = a.leagueName.compareTo(b.leagueName);
                                if (c == 0) c = a.date.compareTo(b.date);
                                return c;
                              });
                            final satirlar = <Object>[];
                            String? onceki;
                            for (final m in sirali) {
                              final baslik = '${ulke(m)} · ${m.leagueName.isEmpty ? 'Diğer' : m.leagueName}';
                              if (baslik != onceki) satirlar.add(baslik);
                              onceki = baslik;
                              satirlar.add(m);
                            }

                            return RefreshIndicator(
                              color: kAccent,
                              onRefresh: () async => _loadMatches(),
                              child: ListView.builder(
                                padding: const EdgeInsets.only(top: 8, bottom: 16),
                                itemCount: satirlar.length,
                                itemBuilder: (context, i) {
                                  final o = satirlar[i];
                                  return o is Match ? _buildMatchCard(o) : _buildSectionHeader(o as String);
                                },
                              ),
                            );
                          }

                          return RefreshIndicator(
                            color: kAccent,
                            onRefresh: () async => _loadMatches(),
                            child: ListView.builder(
                              padding: const EdgeInsets.only(top: 8, bottom: 16),
                              itemCount: matches.length,
                              itemBuilder: (context, index) {
                                final match = matches[index];
                                return _buildMatchCard(match);
                              },
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: Center(
        heightFactor: 1.0,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                child: SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: FilledButton.icon(
                    onPressed: _selectedMatch == null
                        ? null
                        : () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    AnalysisScreen(match: _selectedMatch!),
                              ),
                            );
                            _krediYukle();
                          },
                    icon: const Icon(Icons.auto_awesome),
                    label: const Text(
                      'Analiz Et',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ),
              const AppFooter(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSporBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      child: Row(
        children: [
          for (final s in sporlar)
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: Material(
                  color: _spor == s.kod ? kAccent : kSurface,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                    side: BorderSide(color: _spor == s.kod ? kAccent : kBrand),
                  ),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => _sporSec(s.kod),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(s.ikon, size: 20, color: _spor == s.kod ? Colors.white : kAccent),
                          const SizedBox(height: 2),
                          Text(
                            s.ad,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: _spor == s.kod ? Colors.white : kText,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _bilgi(IconData ikon, String yazi, {bool dene = true}) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(ikon, size: 48, color: kTextSecondary),
            const SizedBox(height: 16),
            Text(yazi, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: kTextSecondary)),
            if (dene) ...[
              const SizedBox(height: 16),
              FilledButton.icon(onPressed: _loadMatches, icon: const Icon(Icons.refresh), label: const Text('Yenile')),
            ],
          ],
        ),
      ),
    );
  }

  /// Basketbol, tenis ve at yarışı listesi (lige / hipodroma göre gruplu)
  Widget _buildSporListesi() {
    final spor = sporBul(_spor);
    return FutureBuilder<SporListesi>(
      future: _sporFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator(color: kAccent));
        }
        if (snapshot.hasError) {
          final e = snapshot.error;
          return _bilgi(Icons.error_outline, e is SunucuHata ? e.mesaj : '${spor.ad} listesi yüklenirken bir sorun oluştu.');
        }
        final veri = snapshot.data;
        if (veri == null) return const SizedBox.shrink();
        var maclar = veri.maclar;
        final tumMaclar = maclar;
        if (_sporGun != 0) {
          final now = DateTime.now();
          final hedef = DateTime(now.year, now.month, now.day).add(Duration(days: _sporGun - 1));
          maclar = maclar.where((m) {
            final d = m.date.toLocal();
            return d.year == hedef.year && d.month == hedef.month && d.day == hedef.day;
          }).toList();
        }
        if (_sporLig != null) maclar = maclar.where((m) => m.leagueSlug == _sporLig).toList();
        if (_searchQuery.isNotEmpty) {
          maclar = maclar
              .where((m) => '${m.home.name} ${m.away.name} ${m.leagueName} ${m.ulke}'.toLowerCase().contains(_searchQuery))
              .toList();
        }
        final filtreler = _spor == 'at' ? const SizedBox.shrink() : _sporFiltreleri(tumMaclar);
        if (maclar.isEmpty) {
          if (tumMaclar.isNotEmpty) {
            return Column(children: [
              filtreler,
              Expanded(child: _bilgi(spor.ikon, 'Bu seçime uygun maç yok. Gün veya lig seçimini değiştirin.', dene: false)),
            ]);
          }
          return _bilgi(spor.ikon, veri.mesaj.isNotEmpty
              ? veri.mesaj
              : _spor == 'at'
                  ? 'Bugün için yaklaşan koşu bulunamadı.'
                  : 'Yaklaşan ${spor.ad.toLowerCase()} maçı bulunamadı.');
        }
        final satirlar = <Object>[];
        if (veri.kaynak.isNotEmpty) satirlar.add('Kaynak: ${veri.kaynak}');
        // Türkiye önce, sonra ülke ve lig adına göre; lig içinde saate göre
        final sirali = List<Match>.of(maclar)
          ..sort((a, b) {
            int tr(Match m) => m.ulke == 'Türkiye' ? 0 : 1;
            var c = tr(a).compareTo(tr(b));
            if (c == 0) c = a.ulke.compareTo(b.ulke);
            if (c == 0) c = a.leagueName.compareTo(b.leagueName);
            if (c == 0) c = a.date.compareTo(b.date);
            return c;
          });
        final gruplar = <String, List<Match>>{};
        for (final m in sirali) {
          final lig = m.leagueName.isEmpty ? 'Diğer' : m.leagueName;
          gruplar.putIfAbsent(m.ulke.isEmpty ? lig : '${m.ulke} · $lig', () => []).add(m);
        }
        for (final g in gruplar.entries) {
          satirlar.add(g.key);
          satirlar.addAll(g.value);
        }
        return Column(children: [
          filtreler,
          Expanded(child: RefreshIndicator(
          color: kAccent,
          onRefresh: () async => _loadMatches(),
          child: ListView.builder(
            padding: const EdgeInsets.only(top: 8, bottom: 16),
            itemCount: satirlar.length,
            itemBuilder: (context, i) {
              final o = satirlar[i];
              if (o is Match) return _buildMatchCard(o);
              final s = o as String;
              if (s.startsWith('Kaynak: ')) {
                return Padding(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                  child: Text(s, style: const TextStyle(color: kTextSecondary, fontSize: 12)),
                );
              }
              return _buildSectionHeader(s);
            },
          ),
        )),
        ]);
      },
    );
  }

  /// Gün seçimi ve "Tüm ligler" düğmesi (basketbol, tenis)
  Widget _sporFiltreleri(List<Match> tum) {
    Widget gun(int deger, String ad) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: ChoiceChip(
            label: Text(ad, style: const TextStyle(fontWeight: FontWeight.w700)),
            selected: _sporGun == deger,
            showCheckmark: false,
            selectedColor: kAccent,
            backgroundColor: kSurface,
            labelStyle: TextStyle(color: _sporGun == deger ? Colors.white : kText),
            side: const BorderSide(color: kBrand),
            onSelected: (_) => setState(() => _sporGun = deger),
          ),
        );
    final secili = _sporLig == null ? null : tum.where((m) => m.leagueSlug == _sporLig).firstOrNull;
    return SizedBox(
      height: 52,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        children: [
          ActionChip(
            avatar: const Icon(Icons.list, size: 16, color: kAccent),
            label: Text(
              secili == null ? (_spor == 'tenis' ? 'Tüm turnuvalar' : 'Tüm ligler') : secili.leagueName,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            backgroundColor: _sporLig == null ? kSurface : kBrand,
            side: const BorderSide(color: kBrand),
            onPressed: () => _sporLigSec(tum),
          ),
          if (_sporLig != null)
            IconButton(
              tooltip: 'Lig seçimini kaldır',
              visualDensity: VisualDensity.compact,
              icon: const Icon(Icons.close, size: 18, color: kAccent),
              onPressed: () => setState(() => _sporLig = null),
            ),
          const SizedBox(width: 8),
          gun(0, 'Tümü'),
          gun(1, 'Bugün'),
          gun(2, 'Yarın'),
        ],
      ),
    );
  }

  /// Ülkelere göre gruplu lig / turnuva seçimi
  void _sporLigSec(List<Match> tum) {
    final ligler = <String, (String, String, int)>{}; // slug -> (ülke, ad, maç sayısı)
    for (final m in tum) {
      final o = ligler[m.leagueSlug];
      ligler[m.leagueSlug] = (m.ulke.isEmpty ? 'Diğer' : m.ulke, m.leagueName, (o?.$3 ?? 0) + 1);
    }
    final sirali = ligler.entries.toList()
      ..sort((a, b) {
        int tr(String u) => u == 'Türkiye' ? 0 : 1;
        var c = tr(a.value.$1).compareTo(tr(b.value.$1));
        if (c == 0) c = a.value.$1.compareTo(b.value.$1);
        if (c == 0) c = a.value.$2.compareTo(b.value.$2);
        return c;
      });
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: kBackground,
      isScrollControlled: true,
      builder: (c) {
        final satirlar = <Widget>[
          ListTile(
            leading: const Icon(Icons.public, color: kAccent),
            title: Text(_spor == 'tenis' ? 'Tüm turnuvalar' : 'Tüm ligler', style: const TextStyle(fontWeight: FontWeight.w800)),
            trailing: Text('${tum.length} maç', style: const TextStyle(color: kTextSecondary)),
            onTap: () {
              setState(() => _sporLig = null);
              Navigator.pop(c);
            },
          ),
        ];
        String? onceki;
        for (final e in sirali) {
          if (e.value.$1 != onceki) satirlar.add(_buildSectionHeader(e.value.$1));
          onceki = e.value.$1;
          satirlar.add(ListTile(
            dense: true,
            selected: _sporLig == e.key,
            selectedColor: kAccent,
            title: Text(e.value.$2, style: const TextStyle(fontWeight: FontWeight.w600)),
            trailing: Text('${e.value.$3}', style: const TextStyle(color: kTextSecondary)),
            onTap: () {
              setState(() => _sporLig = e.key);
              Navigator.pop(c);
            },
          ));
        }
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.75,
          builder: (_, kaydir) => ListView(controller: kaydir, children: satirlar),
        );
      },
    );
  }

  Widget _buildSectionHeader(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w800,
          color: kAccent,
        ),
      ),
    );
  }
}
