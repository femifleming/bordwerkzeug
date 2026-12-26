/**
 * The small standard library. Most of it is Go, checked and compiled like
 * the learner's own code; functions without a body are in `natives` below.
 * `UNKNOWN` names things real Go has and this one doesn't, for a kinder error.
 */
import * as Y from './types.js';
import { quote } from './const.js';
import { runeBytes, fromBytes } from './scan.js';
import { mk, list, runesOf, wrap, Stop } from './rt.js';
import { makeFmt, fmtFloat } from './fmt.js';

const MATH = ['Sqrt', 'Abs', 'Floor', 'Ceil', 'Trunc', 'Sin', 'Cos', 'Tan', 'Exp', 'Log', 'Log2', 'Log10'];

export const SRC = {
  errors: `package errors
type errorString struct{ s string }
func (e *errorString) Error() string { return e.s }
func New(text string) error { return &errorString{text} }
func Unwrap(err error) error {
	u, ok := err.(interface{ Unwrap() error })
	if !ok { return nil }
	return u.Unwrap()
}
func same(a, b error) bool
func asOne(err error, target any) bool
func Is(err, target error) bool {
	if err == nil || target == nil { return err == target }
	for {
		if same(err, target) { return true }
		if x, ok := err.(interface{ Is(error) bool }); ok && x.Is(target) { return true }
		switch x := err.(type) {
		case interface{ Unwrap() error }:
			err = x.Unwrap()
			if err == nil { return false }
		case interface{ Unwrap() []error }:
			for _, e := range x.Unwrap() { if Is(e, target) { return true } }
			return false
		default:
			return false
		}
	}
}
func As(err error, target any) bool {
	for err != nil {
		if asOne(err, target) { return true }
		switch x := err.(type) {
		case interface{ Unwrap() error }:
			err = x.Unwrap()
		case interface{ Unwrap() []error }:
			for _, e := range x.Unwrap() { if As(e, target) { return true } }
			return false
		default:
			return false
		}
	}
	return false
}
type joinError struct{ errs []error }
func (e *joinError) Error() string {
	s := ""
	for i, x := range e.errs { if i > 0 { s += "\\n" }; s += x.Error() }
	return s
}
func (e *joinError) Unwrap() []error { return e.errs }
func Join(errs ...error) error {
	e := &joinError{}
	for _, x := range errs { if x != nil { e.errs = append(e.errs, x) } }
	if len(e.errs) == 0 { return nil }
	return e
}`,
  fmt: `package fmt
import "errors"
type Stringer interface { String() string }
func Sprintf(format string, a ...any) string
func Sprint(a ...any) string
func Sprintln(a ...any) string
func Println(a ...any) (n int, err error)
func Print(a ...any) (n int, err error)
func Printf(format string, a ...any) (n int, err error)
func wrapped(format string, a []any) []error
type wrapError struct { msg string; err error }
func (e *wrapError) Error() string { return e.msg }
func (e *wrapError) Unwrap() error { return e.err }
type wrapErrors struct { msg string; errs []error }
func (e *wrapErrors) Error() string { return e.msg }
func (e *wrapErrors) Unwrap() []error { return e.errs }
func Errorf(format string, a ...any) error {
	s := Sprintf(format, a...)
	es := wrapped(format, a)
	switch len(es) {
	case 0: return errors.New(s)
	case 1: return &wrapError{s, es[0]}
	}
	return &wrapErrors{s, es}
}`,
  os: `package os
func Exit(code int)`,
  strings: `package strings
func Contains(s, sub string) bool { return Index(s, sub) >= 0 }
func HasPrefix(s, p string) bool { return len(s) >= len(p) && s[:len(p)] == p }
func HasSuffix(s, p string) bool { return len(s) >= len(p) && s[len(s)-len(p):] == p }
func Index(s, sub string) int
func LastIndex(s, sub string) int
func Split(s, sep string) []string
func Fields(s string) []string
func Join(elems []string, sep string) string
func Repeat(s string, count int) string
func ReplaceAll(s, old, new string) string
func ToUpper(s string) string
func ToLower(s string) string
func TrimSpace(s string) string
func Trim(s, cut string) string
func TrimPrefix(s, p string) string { if HasPrefix(s, p) { return s[len(p):] }; return s }
func TrimSuffix(s, p string) string { if HasSuffix(s, p) { return s[:len(s)-len(p)] }; return s }
func Cut(s, sep string) (before, after string, found bool) {
	if i := Index(s, sep); i >= 0 { return s[:i], s[i+len(sep):], true }
	return s, "", false
}
func Count(s, sub string) int { return len(Split(s, sub)) - 1 }
func EqualFold(a, b string) bool { return ToLower(a) == ToLower(b) }
type Builder struct { s string }
func (b *Builder) WriteString(s string) (int, error) { b.s += s; return len(s), nil }
func (b *Builder) WriteByte(c byte) error { b.s += string([]byte{c}); return nil }
func (b *Builder) WriteRune(r rune) (int, error) { s := string(r); b.s += s; return len(s), nil }
func (b *Builder) String() string { return b.s }
func (b *Builder) Len() int { return len(b.s) }
func (b *Builder) Reset() { b.s = "" }`,
  strconv: `package strconv
import "errors"
var ErrRange = errors.New("value out of range")
var ErrSyntax = errors.New("invalid syntax")
type NumError struct { Func string; Num string; Err error }
func (e *NumError) Error() string { return "strconv." + e.Func + ": parsing " + Quote(e.Num) + ": " + e.Err.Error() }
func (e *NumError) Unwrap() error { return e.Err }
func parseInt(s string, base int, bits int) (int64, int)
func parseFloat(s string, bits int) (float64, int)
func fail(f, s string, code int) error {
	if code == 1 { return &NumError{f, s, ErrSyntax} }
	if code == 2 { return &NumError{f, s, ErrRange} }
	return nil
}
func Itoa(i int) string { return FormatInt(int64(i), 10) }
func Atoi(s string) (int, error) { n, c := parseInt(s, 10, 64); return int(n), fail("Atoi", s, c) }
func ParseInt(s string, base int, bitSize int) (int64, error) { n, c := parseInt(s, base, bitSize); return n, fail("ParseInt", s, c) }
func ParseFloat(s string, bitSize int) (float64, error) { n, c := parseFloat(s, bitSize); return n, fail("ParseFloat", s, c) }
func ParseBool(s string) (bool, error) {
	switch s {
	case "1", "t", "T", "true", "TRUE", "True": return true, nil
	case "0", "f", "F", "false", "FALSE", "False": return false, nil
	}
	return false, fail("ParseBool", s, 1)
}
func FormatInt(i int64, base int) string
func FormatFloat(f float64, fmt byte, prec, bitSize int) string
func Quote(s string) string`,
  cmp: `package cmp
type Ordered interface { ~int | ~int8 | ~int16 | ~int32 | ~int64 | ~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 | ~uintptr | ~float32 | ~float64 | ~string }
func Compare[T Ordered](x, y T) int {
	if x < y { return -1 }
	if x > y { return 1 }
	return 0
}`,
  iter: `package iter
type Seq[V any] func(yield func(V) bool)
type Seq2[K, V any] func(yield func(K, V) bool)`,
  slices: `package slices
import ("cmp"; "iter")
func Contains[S ~[]E, E comparable](s S, v E) bool { return Index(s, v) >= 0 }
func Index[S ~[]E, E comparable](s S, v E) int { for i := range s { if s[i] == v { return i } }; return -1 }
func IndexFunc[S ~[]E, E any](s S, f func(E) bool) int { for i := range s { if f(s[i]) { return i } }; return -1 }
func Equal[S ~[]E, E comparable](a, b S) bool {
	if len(a) != len(b) { return false }
	for i := range a { if a[i] != b[i] { return false } }
	return true
}
func Reverse[S ~[]E, E any](s S) { for i, j := 0, len(s)-1; i < j; i, j = i+1, j-1 { s[i], s[j] = s[j], s[i] } }
func Clone[S ~[]E, E any](s S) S { if s == nil { return nil }; return append(S([]E{}), s...) }
func Max[S ~[]E, E cmp.Ordered](s S) E {
	if len(s) < 1 { panic("slices.Max: empty list") }
	m := s[0]
	for i := range s { m = max(m, s[i]) }
	return m
}
func Min[S ~[]E, E cmp.Ordered](s S) E {
	if len(s) < 1 { panic("slices.Min: empty list") }
	m := s[0]
	for i := range s { m = min(m, s[i]) }
	return m
}
func Sort[S ~[]E, E cmp.Ordered](s S) { SortStableFunc(s, cmp.Compare[E]) }
func SortFunc[S ~[]E, E any](s S, f func(a, b E) int) { SortStableFunc(s, f) }
func SortStableFunc[S ~[]E, E any](s S, f func(a, b E) int) {
	if len(s) < 13 {
		for i := 1; i < len(s); i++ { for j := i; j > 0 && f(s[j], s[j-1]) < 0; j-- { s[j], s[j-1] = s[j-1], s[j] } }
		return
	}
	m := len(s) / 2
	a := append([]E{}, s[:m]...)
	b := append([]E{}, s[m:]...)
	SortStableFunc(a, f)
	SortStableFunc(b, f)
	i, j := 0, 0
	for k := range s {
		if j >= len(b) || (i < len(a) && f(b[j], a[i]) >= 0) { s[k] = a[i]; i++ } else { s[k] = b[j]; j++ }
	}
}
func Collect[E any](seq iter.Seq[E]) []E { var out []E; for v := range seq { out = append(out, v) }; return out }
func Sorted[E cmp.Ordered](seq iter.Seq[E]) []E { s := Collect(seq); Sort(s); return s }`,
  maps: `package maps
import "iter"
func Keys[M ~map[K]V, K comparable, V any](m M) iter.Seq[K] { return func(yield func(K) bool) { for k := range m { if !yield(k) { return } } } }
func Values[M ~map[K]V, K comparable, V any](m M) iter.Seq[V] { return func(yield func(V) bool) { for _, v := range m { if !yield(v) { return } } } }
func Clone[M ~map[K]V, K comparable, V any](m M) M { if m == nil { return nil }; r := make(M, len(m)); for k, v := range m { r[k] = v }; return r }`,
  sort: `package sort
import "slices"
func anyLen(x any) int
func anySwap(x any, i, j int)
func SliceStable(x any, less func(i, j int) bool) { n := anyLen(x); for i := 1; i < n; i++ { for j := i; j > 0 && less(j, j-1); j-- { anySwap(x, j, j-1) } } }
func Slice(x any, less func(i, j int) bool) { SliceStable(x, less) }
func Ints(x []int) { slices.Sort(x) }
func Strings(x []string) { slices.Sort(x) }
func Float64s(x []float64) { slices.Sort(x) }`,
  math: `package math
const (
	Pi = 3.14159265358979323846264338327950288419716939937510582097494459
	MaxInt = 1<<63 - 1
	MinInt = -1 << 63
	MaxInt64 = 1<<63 - 1
	MinInt64 = -1 << 63
	MaxInt32 = 1<<31 - 1
	MinInt32 = -1 << 31
	MaxInt16 = 32767
	MinInt16 = -32768
	MaxUint8 = 255
	MaxFloat64 = 1.79769313486231570814527423731704356798070e+308
)
${MATH.map((f) => `func ${f}(x float64) float64`).join('\n')}
func Round(x float64) float64
func Pow(x, y float64) float64
func Mod(x, y float64) float64
func Max(x, y float64) float64
func Min(x, y float64) float64
func NaN() float64
func Inf(sign int) float64
func IsNaN(f float64) bool { return f != f }`,
  time: `package time
type Duration int64
const (
	Nanosecond Duration = 1
	Microsecond = 1000 * Nanosecond
	Millisecond = 1000 * Microsecond
	Second = 1000 * Millisecond
	Minute = 60 * Second
	Hour = 60 * Minute
)
func durStr(d Duration) string
func (d Duration) String() string { return durStr(d) }
func (d Duration) Seconds() float64 { return float64(d) / 1e9 }
func (d Duration) Minutes() float64 { return float64(d) / 6e10 }
func (d Duration) Milliseconds() int64 { return int64(d) / 1000000 }
func (d Duration) Truncate(m Duration) Duration { if m <= 0 { return d }; return d - d%m }
func (d Duration) Round(m Duration) Duration { if m <= 0 { return d }; r := d % m; if r+r < m { return d - r }; return d + m - r }
type Time struct { ns int64 }
func now() int64
func Now() Time { return Time{now()} }
func Since(t Time) Duration { return Now().Sub(t) }
func Until(t Time) Duration { return t.Sub(Now()) }
func (t Time) Sub(u Time) Duration { return Duration(t.ns - u.ns) }
func (t Time) Add(d Duration) Time { return Time{t.ns + int64(d)} }
func (t Time) Before(u Time) bool { return t.ns < u.ns }
func (t Time) After(u Time) bool { return t.ns > u.ns }
func Sleep(d Duration)
func start(d Duration, f func()) int
func stop(id int) bool
type Timer struct { C <-chan Time; id int }
func ticker(c chan Time) func() { return func() { select { case c <- Now(): default: } } }
func NewTimer(d Duration) *Timer { c := make(chan Time, 1); return &Timer{c, start(d, ticker(c))} }
func After(d Duration) <-chan Time { return NewTimer(d).C }
func AfterFunc(d Duration, f func()) *Timer { return &Timer{nil, start(d, f)} }
func (t *Timer) Stop() bool { return stop(t.id) }
type Ticker struct { C <-chan Time; id int; f func(); d Duration }
func NewTicker(d Duration) *Ticker {
	if d <= 0 { panic("non-positive interval for NewTicker") }
	c := make(chan Time, 1)
	send := ticker(c)
	t := &Ticker{C: c, d: d}
	t.f = func() { t.id = start(t.d, t.f); send() }
	t.id = start(d, t.f)
	return t
}
func (t *Ticker) Stop() { stop(t.id) }`,
  sync: `package sync
type Mutex struct { s int }
func (m *Mutex) Lock()
func (m *Mutex) Unlock()
type RWMutex struct { s int }
func (m *RWMutex) Lock()
func (m *RWMutex) Unlock()
func (m *RWMutex) RLock()
func (m *RWMutex) RUnlock()
type WaitGroup struct { n int }
func (w *WaitGroup) Add(delta int)
func (w *WaitGroup) Done() { w.Add(-1) }
func (w *WaitGroup) Wait()
func (w *WaitGroup) Go(f func()) { w.Add(1); go func() { defer w.Done(); f() }() }
type Once struct { m Mutex; done bool }
func (o *Once) Do(f func()) { o.m.Lock(); defer o.m.Unlock(); if !o.done { defer func() { o.done = true }(); f() } }`,
  'sync/atomic': `package atomic
func point(p any)
type Int64 struct { v int64 }
func (x *Int64) Add(d int64) int64 { point(x); x.v += d; return x.v }
func (x *Int64) Load() int64 { point(x); return x.v }
func (x *Int64) Store(v int64) { point(x); x.v = v }`,
  goexit: `package goexit
func Now()`,
  context: `package context
import ("errors"; "time")
type Context interface {
	Deadline() (deadline time.Time, ok bool)
	Done() <-chan struct{}
	Err() error
	Value(key any) any
}
type CancelFunc func()
var Canceled = errors.New("context canceled")
type deadlineErr struct{}
func (deadlineErr) Error() string { return "context deadline exceeded" }
var DeadlineExceeded error = deadlineErr{}
type empty struct {}
func (empty) Deadline() (t time.Time, ok bool) { return }
func (empty) Done() <-chan struct{} { return nil }
func (empty) Err() error { return nil }
func (empty) Value(key any) any { return nil }
func Background() Context { return empty{} }
func TODO() Context { return empty{} }
type cancelCtx struct {
	Context
	done chan struct{}
	err error
	kids map[*cancelCtx]bool
	at time.Time
	timed bool
	timer *time.Timer
}
func point(p any)
func (c *cancelCtx) Done() <-chan struct{} { return c.done }
func (c *cancelCtx) Err() error { point(c); return c.err }
func (c *cancelCtx) Deadline() (time.Time, bool) { if c.timed { return c.at, true }; return c.Context.Deadline() }
type selfKey struct{}
func (c *cancelCtx) Value(key any) any { if _, ok := key.(selfKey); ok { return c }; return c.Context.Value(key) }
func (c *cancelCtx) cancel(err error) {
	if c.err != nil { return }
	c.err = err
	point(c)
	close(c.done)
	if c.timer != nil { c.timer.Stop() }
	for k := range c.kids { k.cancel(err) }
	if p, ok := c.Context.Value(selfKey{}).(*cancelCtx); ok { delete(p.kids, c) }
}
func child(parent Context) *cancelCtx {
	if parent == nil { panic("cannot create context from nil parent") }
	c := &cancelCtx{Context: parent, done: make(chan struct{}), kids: map[*cancelCtx]bool{}}
	if p, ok := parent.Value(selfKey{}).(*cancelCtx); ok {
		if p.err == nil { p.kids[c] = true } else { c.cancel(p.err) }
	}
	return c
}
func WithCancel(parent Context) (Context, CancelFunc) { c := child(parent); return c, func() { c.cancel(Canceled) } }
func WithTimeout(parent Context, d time.Duration) (Context, CancelFunc) {
	c := child(parent)
	at := time.Now().Add(d)
	if cur, ok := parent.Deadline(); !ok || at.Before(cur) {
		c.at, c.timed = at, true
		if d <= 0 { c.cancel(DeadlineExceeded) } else if c.err == nil { c.timer = time.AfterFunc(d, func() { c.cancel(DeadlineExceeded) }) }
	}
	return c, func() { c.cancel(Canceled) }
}`,
  testing: `package testing
import ("fmt"; "goexit"; "strings")
type T struct {
	name string
	up *T
	failed, skipped bool
	log []string
	subs []*T
	after []func()
}
func where() string
func report(name string, up string, failed, skipped bool, log string)
func (t *T) put(s string) { t.log = append(t.log, where() + ": " + strings.TrimSuffix(s, "\\n")) }
func (t *T) Name() string { return t.name }
func (t *T) Helper() {}
func (t *T) Fail() { for x := t; x != nil; x = x.up { x.failed = true } }
func (t *T) FailNow() { t.Fail(); goexit.Now() }
func (t *T) Log(args ...any) { t.put(fmt.Sprintln(args...)) }
func (t *T) Logf(format string, args ...any) { t.put(fmt.Sprintf(format, args...)) }
func (t *T) Error(args ...any) { t.put(fmt.Sprintln(args...)); t.Fail() }
func (t *T) Errorf(format string, args ...any) { t.put(fmt.Sprintf(format, args...)); t.Fail() }
func (t *T) Fatal(args ...any) { t.put(fmt.Sprintln(args...)); t.FailNow() }
func (t *T) Fatalf(format string, args ...any) { t.put(fmt.Sprintf(format, args...)); t.FailNow() }
func (t *T) Skip(args ...any) { t.put(fmt.Sprintln(args...)); t.skipped = true; goexit.Now() }
func (t *T) Cleanup(f func()) { t.after = append(t.after, f) }
func (t *T) run(f func(*T)) {
	done := make(chan bool)
	go func() {
		defer close(done)
		defer func() { for i := len(t.after) - 1; i >= 0; i-- { t.after[i]() } }()
		f(t)
	}()
	<-done
	up := ""
	if t.up != nil { up = t.up.name }
	report(t.name, up, t.failed, t.skipped, strings.Join(t.log, "\\n"))
	if t.up == nil { t.show("") }
}
func (t *T) show(in string) {
	word := "PASS"
	if t.failed { word = "FAIL" } else if t.skipped { word = "SKIP" }
	fmt.Printf("%s--- %s: %s\\n", in, word, t.name)
	for _, l := range t.log { fmt.Printf("%s    %s\\n", in, l) }
	for _, s := range t.subs { s.show(in + "    ") }
}
func (t *T) Run(name string, f func(t *T)) bool {
	sub := &T{name: t.name + "/" + strings.ReplaceAll(name, " ", "_"), up: t}
	t.subs = append(t.subs, sub)
	sub.run(f)
	return !sub.failed
}
type Test struct { Name string; F func(*T) }
func Main(tests []Test) {
	failed := false
	for _, x := range tests {
		t := &T{name: x.Name}
		t.run(x.F)
		if t.failed { failed = true }
	}
	if failed { fmt.Println("FAIL") } else { fmt.Println("PASS") }
}`,
};

export const UNKNOWN = {
  fmt: ['Sscanf', 'Sscan', 'Scan', 'Scanln', 'Scanf', 'Fprintf', 'Fprintln', 'Fprint', 'Append', 'Formatter'],
  strings: ['SplitN', 'SplitAfter', 'SplitSeq', 'FieldsFunc', 'Map', 'Title', 'Replace', 'NewReader', 'NewReplacer', 'TrimLeft', 'TrimRight', 'TrimFunc', 'IndexByte', 'IndexRune', 'IndexAny', 'IndexFunc', 'ContainsRune', 'ContainsAny', 'CutPrefix', 'CutSuffix', 'Compare'],
  strconv: ['ParseUint', 'FormatUint', 'FormatBool', 'Unquote'],
  time: ['Date', 'Parse', 'ParseDuration', 'Month', 'Weekday', 'UTC', 'Local', 'RFC3339', 'Unix', 'Tick'],
  os: ['Open', 'Create', 'Remove', 'ReadFile', 'WriteFile', 'ReadDir', 'Stdin', 'Stdout', 'Stderr', 'Args', 'Getenv'],
  sync: ['Map', 'Pool', 'Cond', 'NewCond', 'OnceFunc', 'OnceValue', 'Locker'],
  'sync/atomic': ['Value', 'Pointer', 'Bool', 'Int32', 'Uint64', 'AddInt64', 'LoadInt64', 'StoreInt64', 'AddInt32', 'CompareAndSwapInt64'],
  testing: ['TB', 'B', 'F', 'M', 'Short', 'Verbose', 'Benchmark'],
  context: ['WithValue', 'WithDeadline', 'WithCancelCause', 'Cause', 'AfterFunc', 'WithoutCancel'],
  errors: ['ErrUnsupported'],
  sort: ['Sort', 'Stable', 'Search', 'SearchInts', 'Interface', 'Reverse', 'IntSlice', 'StringSlice'],
  slices: ['ContainsFunc', 'Concat', 'Insert', 'Delete', 'DeleteFunc', 'Compact', 'BinarySearch', 'MaxFunc', 'MinFunc', 'IsSorted', 'Values', 'All', 'Chunk', 'SortedFunc'],
  maps: ['All', 'Copy', 'Equal', 'DeleteFunc', 'Collect'],
  math: ['E', 'Sqrt2', 'Atan2', 'Hypot', 'IsInf', 'Cbrt', 'Asin', 'Acos', 'Atan', 'Modf', 'MaxUint32', 'MaxInt8'],
};

/** Natives that may have to wait: generator functions. */
export const WAITS = new Set(['time_Sleep', 'sync_Mutex_Lock', 'sync_RWMutex_Lock', 'sync_RWMutex_RLock', 'sync_WaitGroup_Wait']);
/** Packages that need the scheduler even if nobody writes `go`. */
export const NEEDS_SCHED = new Set(['time', 'sync', 'context', 'testing']);

export function natives(R, opts) {
  const F = R.fmt = makeFmt(R);
  const tests = R.tests = [];
  const { under } = Y;
  const each = (s, f) => runesOf(s).map((r) => { const c = f(String.fromCodePoint(r)); return [...c].length === 1 ? runeBytes(c.codePointAt(0)) : runeBytes(r); }).join('');
  const cutSet = (s, inSet) => { const l = runesOf(s); let a = 0; let b = l.length; while (a < b && inSet(l[a])) a++; while (b > a && inSet(l[b - 1])) b--; return l.slice(a, b).map(runeBytes).join(''); };
  const space = (r) => /\s/.test(String.fromCodePoint(r));
  const parse = (s, base, bits) => {
    let t = s; let neg = false;
    if (/^[+-]/.test(t)) { neg = t[0] === '-'; t = t.slice(1); }
    if (!t) return [0, 1];
    let v = 0n;
    for (const c of t) { const d = /[0-9a-zA-Z]/.test(c) ? parseInt(c, 36) : 99; if (d >= (base || 10)) return [0, 1]; v = v * BigInt(base || 10) + BigInt(d); }
    if (neg) v = -v;
    const hi = (1n << BigInt((bits || 64) - 1)) - 1n;
    return v > hi ? [wrap(hi, 64), 2] : v < -hi - 1n ? [wrap(-hi - 1n, 64), 2] : [wrap(v, 64), 0];
  };
  const timers = new Map(); let tid = 0;
  // hand the lock on to whoever has waited longest
  const free = { w: (m) => m._s === 0, r: (m) => m._s >= 0 };
  const take = { w: (m) => { m._s = -1; }, r: (m) => { m._s++; } };
  const lock = (why, how) => function* l(m) {
    if (m === null) R.N();
    const q = m.$q || (m.$q = []);
    if (q.length || !free[how](m)) { const w = []; q.push([how, w]); yield* R.wait(w, why); } else take[how](m);
    R.acq(m);
  };
  const pass = (m) => { R.rel(m); const q = m.$q || []; while (q.length && free[q[0][0]](m)) { const [how, w] = q.shift(); take[how](m); R.ready(w[0]); } };
  const unlock = (name) => (m) => { if (m === null) R.N(); if (m._s !== -1) R.fatal(name, R.L); m._s = 0; pass(m); };
  const EPOCH = 1767258000n * 1000000000n; // 1 January 2026, 09:00 UTC
  const dec = (v, k) => { const s = String(v).padStart(k + 1, '0'); const f = k ? s.slice(-k).replace(/0+$/, '') : ''; return (k ? s.slice(0, -k) : s) + (f ? '.' + f : ''); };
  const point = (p) => { R.acq(p.v); R.rel(p.v); };
  const say = (s) => { R.write(s); return [s.length, null]; };
  const n = {
    errors_same: (a, b) => (a.t === b.t && Y.comparable(a.t.ty, true) ? R.ie(a, b) : false),
    errors_asOne: (e, p) => {
      if (p === null) R.panic(R.str('errors: target cannot be nil'));
      const t = under(p.t.ty);
      if (t.k !== 'ptr' || p.v === null) R.panic(R.str('errors: target must be a non-nil pointer'));
      if (!R.is(e, R.d(t.elem.id))) return false;
      R.store(p.v, t.elem, under(t.elem).k === 'iface' ? e : e.v);
      return true;
    },
    fmt_Sprintf: F.sprintf, fmt_Sprint: F.sprint, fmt_Sprintln: F.sprintln,
    fmt_Println: (a) => say(F.sprintln(a)),
    fmt_Print: (a) => say(F.sprint(a)),
    fmt_Printf: (f, a) => say(F.sprintf(f, a)),
    fmt_wrapped: (f, a) => mk(F.wrapped(f, a)),
    os_Exit: (c) => { throw new Stop('', c, R.L, 'exit'); },
    strings_Index: (s, t) => s.indexOf(t),
    strings_LastIndex: (s, t) => s.lastIndexOf(t),
    strings_Split: (s, sep) => mk(sep === '' ? runesOf(s).map(runeBytes) : s.split(sep)),
    strings_Fields: (s) => { const out = []; let w = ''; for (const r of runesOf(s)) { if (space(r)) { if (w) out.push(w); w = ''; } else w += runeBytes(r); } if (w) out.push(w); return mk(out); },
    strings_Join: (l, sep) => list(l).join(sep),
    strings_Repeat: (s, k) => { if (k < 0) R.panic(R.str('strings: negative Repeat count')); if (s.length * k > 1e7) throw new Stop('stopped: strings.Repeat would make too long a string', 1, R.L, 'limit'); return s.repeat(k); },
    strings_ReplaceAll: (s, a, b) => (a === '' ? b + runesOf(s).map((r) => runeBytes(r) + b).join('') : s.split(a).join(b)),
    strings_ToUpper: (s) => each(s, (c) => c.toUpperCase()),
    strings_ToLower: (s) => each(s, (c) => c.toLowerCase()),
    strings_TrimSpace: (s) => cutSet(s, space),
    strings_Trim: (s, cut) => { const c = runesOf(cut); return cutSet(s, (r) => c.includes(r)); },
    strconv_parseInt: parse,
    strconv_parseFloat: (s, bits) => {
      if (/^[+-]?inf(inity)?$/i.test(s)) return [s[0] === '-' ? -Infinity : Infinity, 0];
      if (/^nan$/i.test(s)) return [NaN, 0];
      if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return [0, 1];
      const v = bits === 32 ? Math.fround(Number(s)) : Number(s);
      return [v, Number.isFinite(v) ? 0 : 2];
    },
    strconv_FormatInt: (v, b) => v.toString(b),
    strconv_FormatFloat: (v, f, p, bits) => fmtFloat(v, String.fromCharCode(f), p, bits),
    strconv_Quote: quote,
    sort_anyLen: (x) => R.len(x.v),
    sort_anySwap: (x, i, j) => { const { a, o } = x.v; const t = a[o + i]; a[o + i] = a[o + j]; a[o + j] = t; },
    math_Pow: (x, y) => (x === 1 ? 1 : x ** y), math_Mod: (x, y) => x % y, math_Max: Math.max, math_Min: Math.min,
    math_NaN: () => NaN, math_Inf: (s) => (s >= 0 ? Infinity : -Infinity),
    math_Round: (x) => (x < 0 ? -Math.round(-x) : Math.round(x)),
    time_durStr: (d) => {
      if (d === 0) return '0s';
      const v = d < 0 ? -BigInt(d) : BigInt(d);
      let s;
      if (v < 1000000000n) { const [u, k] = v < 1000n ? ['ns', 0] : v < 1000000n ? ['\u00c2\u00b5s', 3] : ['ms', 6]; s = dec(v, k) + u; } else {
        const h = v / 3600000000000n; const m = (v / 60000000000n) % 60n;
        s = (h ? h + 'h' : '') + (h || m ? m + 'm' : '') + dec(v % 60000000000n, 9) + 's';
      }
      return (d < 0 ? '-' : '') + s;
    },
    time_now: () => wrap(EPOCH + BigInt(Math.round(R.now)), 64),
    time_Sleep: (d) => R.sleep(d),
    time_start: (d, f) => { const id = ++tid; const line = R.L; timers.set(id, R.timer(d, () => { timers.delete(id); R.go(f(), line); })); return id; },
    time_stop: (id) => { const t = timers.get(id); timers.delete(id); return !!t && R.untimer(t); },
    sync_Mutex_Lock: lock('sync.Mutex.Lock', 'w'),
    sync_Mutex_Unlock: unlock('sync: unlock of unlocked mutex'),
    sync_RWMutex_Lock: lock('sync.RWMutex.Lock', 'w'),
    sync_RWMutex_RLock: lock('sync.RWMutex.RLock', 'r'),
    sync_RWMutex_Unlock: unlock('sync: Unlock of unlocked RWMutex'),
    sync_RWMutex_RUnlock: (m) => { if (m._s <= 0) R.fatal('sync: RUnlock of unlocked RWMutex', R.L); m._s--; pass(m); },
    sync_WaitGroup_Add: (w, d) => {
      w._n += d;
      if (w._n < 0) R.panic(R.str('sync: negative WaitGroup counter'));
      if (d < 0) R.rel(w);
      if (w._n === 0 && w.$q) { const q = w.$q; w.$q = null; for (const g of q) R.ready(g); }
    },
    sync_WaitGroup_Wait: function* wait(w) { if (w._n > 0) { w.$q = w.$q || []; yield* R.wait(w.$q, 'sync.WaitGroup.Wait'); } R.acq(w); },
    atomic_point: point, context_point: point,
    goexit_Now: () => R.goexit(),
    testing_where: () => opts.where(R.L),
    testing_report: (name, up, failed, skipped, log) => { tests.push({ name: fromBytes(name), parent: fromBytes(up), ok: !failed, skipped, log: fromBytes(log) }); },
  };
  for (const f of MATH) n[`math_${f}`] = Math[f.toLowerCase()];
  return n;
}
