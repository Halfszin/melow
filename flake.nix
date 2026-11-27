# Maintainer: Dorian Luyet (@DurianTheWAV), with linux/nix/package.nix.
{
  description = "Kohako: Maru lives at the top of your screen and keeps an eye on your AI coding agents";

  # Try it:          nix run github:Halfszin/melow
  # On NixOS, add the flake to your inputs, then:
  #   environment.systemPackages = [ inputs.kohako.packages.${pkgs.stdenv.hostPlatform.system}.default ];
  # Through the overlay instead, allow it in your own nixpkgs config, since the
  # artwork is not free (see meta.license in linux/nix/package.nix):
  #   nixpkgs.overlays = [ inputs.kohako.overlays.default ];
  #   nixpkgs.config.allowUnfreePredicate = pkg: lib.getName pkg == "kohako";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      inherit (nixpkgs) lib;

      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];

      forAllSystems =
        f:
        lib.genAttrs systems (
          system:
          f (
            import nixpkgs {
              inherit system;
              # Only for this package: building it for yourself is what its
              # license allows.
              config.allowUnfreePredicate = pkg: lib.getName pkg == "kohako";
            }
          )
        );
    in
    {
      packages = forAllSystems (pkgs: {
        kohako = pkgs.callPackage ./linux/nix/package.nix { };
        default = self.packages.${pkgs.stdenv.hostPlatform.system}.kohako;
      });

      overlays.default = final: prev: {
        kohako = final.callPackage ./linux/nix/package.nix { };
      };

      # The toolchain and libraries to work on the Linux app: `nix develop`, then
      # `cd windows && npm ci && npm run tauri dev`.
      devShells = forAllSystems (
        pkgs:
        let
          kohako = self.packages.${pkgs.stdenv.hostPlatform.system}.kohako;
        in
        {
          default = pkgs.mkShell {
            inputsFrom = [ kohako ];
            SHERPA_ONNX_LIB_DIR = "${kohako.sherpaOnnxStatic}/lib";
          };
        }
      );

      formatter = forAllSystems (pkgs: pkgs.nixfmt);
    };
}
