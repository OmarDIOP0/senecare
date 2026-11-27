using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SeneCare.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlaceCenters : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "center_latitude",
                table: "regions",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_longitude",
                table: "regions",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_latitude",
                table: "neighborhoods",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_longitude",
                table: "neighborhoods",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_latitude",
                table: "departments",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_longitude",
                table: "departments",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_latitude",
                table: "communes",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "center_longitude",
                table: "communes",
                type: "float",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "center_latitude",
                table: "regions");

            migrationBuilder.DropColumn(
                name: "center_longitude",
                table: "regions");

            migrationBuilder.DropColumn(
                name: "center_latitude",
                table: "neighborhoods");

            migrationBuilder.DropColumn(
                name: "center_longitude",
                table: "neighborhoods");

            migrationBuilder.DropColumn(
                name: "center_latitude",
                table: "departments");

            migrationBuilder.DropColumn(
                name: "center_longitude",
                table: "departments");

            migrationBuilder.DropColumn(
                name: "center_latitude",
                table: "communes");

            migrationBuilder.DropColumn(
                name: "center_longitude",
                table: "communes");
        }
    }
}
