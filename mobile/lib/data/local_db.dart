import 'dart:convert';
import 'dart:math';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_sqlcipher/sqflite.dart';

/// Encrypted local SQLite storage backed by SQLCipher with keys stored in Android Keystore.
/// Falls back cleanly to an in-memory map in headless Flutter widget tests.
class LocalEncryptedDb {
  static const _keyStorageName = 'baqi_sqlcipher_master_key_v1';
  static const _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  Database? _db;
  final bool inMemory;
  final Map<String, String> _memKv = {};

  LocalEncryptedDb({this.inMemory = false});

  Future<void> init() async {
    if (inMemory) return;
    final key = await _getOrCreateDbKey();
    final dbDir = await getDatabasesPath();
    final dbPath = p.join(dbDir, 'baqi_encrypted.db');
    _db = await openDatabase(
      dbPath,
      password: key,
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE kv_store (
            k TEXT PRIMARY KEY,
            v TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        ''');
        await db.execute('''
          CREATE TABLE sync_outbox (
            id TEXT PRIMARY KEY,
            entity TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          )
        ''');
      },
    );
  }

  Future<String> _getOrCreateDbKey() async {
    final existing = await _secureStorage.read(key: _keyStorageName);
    if (existing != null && existing.length >= 32) return existing;
    final rnd = Random.secure();
    final bytes = List<int>.generate(32, (_) => rnd.nextInt(256));
    final key = base64UrlEncode(bytes);
    await _secureStorage.write(key: _keyStorageName, value: key);
    return key;
  }

  Future<String?> readString(String key) async {
    if (inMemory) return _memKv[key];
    if (_db == null) await init();
    final rows = await _db!.query('kv_store', where: 'k = ?', whereArgs: [key], limit: 1);
    if (rows.isEmpty) return null;
    return rows.first['v'] as String;
  }

  Future<void> writeString(String key, String value) async {
    if (inMemory) {
      _memKv[key] = value;
      return;
    }
    if (_db == null) await init();
    await _db!.insert(
      'kv_store',
      {'k': key, 'v': value, 'updated_at': DateTime.now().toUtc().toIso8601String()},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<void> deleteKey(String key) async {
    if (inMemory) {
      _memKv.remove(key);
      return;
    }
    if (_db == null) await init();
    await _db!.delete('kv_store', where: 'k = ?', whereArgs: [key]);
  }

  /// Securely wipes all local account-scoped data on sign-out to prevent mixing accounts.
  Future<void> wipeAccountData() async {
    if (inMemory) {
      _memKv.clear();
      return;
    }
    if (_db == null) await init();
    await _db!.delete('kv_store');
    await _db!.delete('sync_outbox');
  }
}
